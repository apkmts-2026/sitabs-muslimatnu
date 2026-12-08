import crypto from 'crypto';
import type {
  ClassRecord,
  MigrationIssueRecord,
  MigrationSummary,
  SessionPeriod,
  StudentRecord,
  TransactionRecord,
} from './types.ts';

export interface ParsedSourceRow {
  rowNumber: number;
  timestampRaw: string;
  tanggalRaw: string;
  tanggalIso: string;
  kelasCode: string;
  kelasId: string;
  namaRaw: string;
  namaClean: string;
  tabunganWajib: number;
  tabunganReguler: number;
  potongan: number;
  keterangan: string;
  pengimput: string;
  sesi: SessionPeriod;
  kunci: string;
}

export interface ParsedMigrationPreview {
  sourceName: string;
  detectedHeaders: string[];
  mappedColumns: Array<{ sourceHeader: string; mappedTo: string; note?: string }>;
  totalRows: number;
  validRows: ParsedSourceRow[];
  issues: MigrationIssueRecord[];
  uniqueStudentsPreview: Array<{ nama: string; kelasId: string; kelasNama: string }>;
  reconciliation: {
    sourceWajib: number;
    sourceReguler: number;
    sourcePotongan: number;
    validWajib: number;
    validReguler: number;
    validPotongan: number;
    issueWajib: number;
    issueReguler: number;
    issuePotongan: number;
    duplicateCount: number;
    missingStudentCount: number;
    zeroRowCount: number;
  };
}

// Column header mapping including the real Excel typo "KEAS 5B" -> "5B"
const CLASS_COLUMN_ALIASES: Record<string, string> = {
  'KELAS 1A': '1A',
  'KELAS 1B': '1B',
  'KELAS 2A': '2A',
  'KELAS 2B': '2B',
  'KELAS 3': '3',
  'KELAS 4': '4',
  'KELAS 5A': '5A',
  'KEAS 5B': '5B',
  'KELAS 5B': '5B',
  'KELAS 6A': '6A',
  'KELAS 6B': '6B',
};

export function normalizeClassCode(raw: string): string {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (CLASS_COLUMN_ALIASES[cleaned]) return CLASS_COLUMN_ALIASES[cleaned];
  const stripped = cleaned.replace(/^(KELAS|KEAS)\s+/i, '').trim();
  if (['1A', '1B', '2A', '2B', '3', '4', '5A', '5B', '6A', '6B'].includes(stripped)) {
    return stripped;
  }
  return '';
}

export function cleanStudentName(rawName: string): string {
  // Strip leading list numbering (e.g., "1 ABIL HASAN AL SAYYIDI" -> "ABIL HASAN AL SAYYIDI")
  // Never treat this leading number as NIS!
  const trimmed = String(rawName || '').trim().replace(/\s+/g, ' ');
  const withoutNumber = trimmed.replace(/^\d+[\.\-\s]+/, '').trim();
  return withoutNumber || trimmed;
}

export function parseRupiahNumber(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
  }
  const str = String(val ?? '').trim();
  if (!str) return 0;
  // Handle Indonesian formats like "Rp 2.000", "2,000", "2000"
  const cleaned = str.replace(/Rp\.?/gi, '').replace(/\s+/g, '');
  // If digits with thousands dot/comma and no decimals
  const normalized = cleaned.replace(/[.,](?=\d{3}(?:[.,]|$))/g, '').replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.round(num));
}

export function parseIndonesianDateToIso(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // DD/MM/YYYY or D/M/YYYY (optionally with time)
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Excel serial date number
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    const epoch = new Date(Date.UTC(1899, 11, 30));
    const dt = new Date(epoch.getTime() + serial * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }

  return '';
}

export function parseCsvText(csvContent: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvContent.length; i++) {
    const ch = csvContent[i];
    const next = csvContent[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
}

export function analyzeMatrixRows(
  matrix: string[][],
  sourceName: string,
  classes: ClassRecord[]
): ParsedMigrationPreview {
  const classByCode = new Map<string, ClassRecord>();
  for (const c of classes) {
    classByCode.set(c.NAMA_KELAS.toUpperCase(), c);
  }

  if (matrix.length < 2) {
    return {
      sourceName,
      detectedHeaders: [],
      mappedColumns: [],
      totalRows: 0,
      validRows: [],
      issues: [],
      uniqueStudentsPreview: [],
      reconciliation: {
        sourceWajib: 0,
        sourceReguler: 0,
        sourcePotongan: 0,
        validWajib: 0,
        validReguler: 0,
        validPotongan: 0,
        issueWajib: 0,
        issueReguler: 0,
        issuePotongan: 0,
        duplicateCount: 0,
        missingStudentCount: 0,
        zeroRowCount: 0,
      },
    };
  }

  const headers = matrix[0].map((h) => String(h || '').trim());
  const normalizedHeaders = headers.map((h) => h.toUpperCase().replace(/\s+/g, ' '));

  const mappedColumns: Array<{ sourceHeader: string; mappedTo: string; note?: string }> = [];
  const classColIndices: Array<{ idx: number; code: string; rawHeader: string }> = [];

  let idxTimestamp = -1;
  let idxKelas = -1;
  let idxNamaGeneric = -1;
  let idxTanggal = -1;
  let idxWajib = -1;
  let idxReguler = -1;
  let idxPotongan = -1;
  let idxKeterangan = -1;
  let idxPengimput = -1;
  let idxSesi = -1;
  let idxKunci = -1;

  normalizedHeaders.forEach((nh, i) => {
    const raw = headers[i];
    if (CLASS_COLUMN_ALIASES[nh]) {
      const code = CLASS_COLUMN_ALIASES[nh];
      classColIndices.push({ idx: i, code, rawHeader: raw });
      mappedColumns.push({
        sourceHeader: raw,
        mappedTo: `SISWA (Kelas ${code})`,
        note: nh === 'KEAS 5B' ? 'Koreksi otomatis typo header KEAS 5B -> KELAS 5B' : undefined,
      });
    } else if (nh.includes('TIMESTAMP') || nh === 'WAKTU') {
      idxTimestamp = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'TIMESTAMP' });
    } else if (nh === 'KELAS' || nh === 'TINGKAT') {
      idxKelas = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'TINGKAT / KELAS' });
    } else if (nh.includes('NAMA SISWA') || nh === 'NAMA') {
      idxNamaGeneric = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'NAMA_SISWA' });
    } else if (nh.includes('TANGGAL')) {
      idxTanggal = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'TANGGAL_TRANSAKSI' });
    } else if (nh.includes('WAJIB')) {
      idxWajib = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'TABUNGAN_WAJIB' });
    } else if (nh.includes('REGULER')) {
      idxReguler = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'TABUNGAN_REGULER' });
    } else if (nh.includes('POTONGAN')) {
      idxPotongan = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'POTONGAN' });
    } else if (nh.includes('KETERANGAN')) {
      idxKeterangan = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'KETERANGAN' });
    } else if (nh.includes('PENGIMPUT') || nh.includes('PETUGAS')) {
      idxPengimput = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'PENGIMPUT' });
    } else if (nh.includes('SESI')) {
      idxSesi = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'SESI' });
    } else if (nh.includes('KUNCI')) {
      idxKunci = i;
      mappedColumns.push({ sourceHeader: raw, mappedTo: 'REFERENSI_KUNCI' });
    }
  });

  const validRows: ParsedSourceRow[] = [];
  const issues: MigrationIssueRecord[] = [];
  const seenFingerprints = new Set<string>();
  const uniqueStudentMap = new Map<string, { nama: string; kelasId: string; kelasNama: string }>();

  let sourceWajib = 0;
  let sourceReguler = 0;
  let sourcePotongan = 0;
  let validWajib = 0;
  let validReguler = 0;
  let validPotongan = 0;
  let issueWajib = 0;
  let issueReguler = 0;
  let issuePotongan = 0;
  let duplicateCount = 0;
  let missingStudentCount = 0;
  let zeroRowCount = 0;

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const rowNumber = r + 1;

    const timestampRaw = idxTimestamp >= 0 ? String(row[idxTimestamp] ?? '').trim() : '';
    const tanggalRaw = idxTanggal >= 0 ? String(row[idxTanggal] ?? '').trim() : '';
    const tanggalIso =
      parseIndonesianDateToIso(tanggalRaw) || parseIndonesianDateToIso(timestampRaw);

    const tabunganWajib = idxWajib >= 0 ? parseRupiahNumber(row[idxWajib]) : 0;
    const tabunganReguler = idxReguler >= 0 ? parseRupiahNumber(row[idxReguler]) : 0;
    const potongan = idxPotongan >= 0 ? parseRupiahNumber(row[idxPotongan]) : 0;
    const keterangan = idxKeterangan >= 0 ? String(row[idxKeterangan] ?? '').trim() : '';
    const pengimput =
      (idxPengimput >= 0 ? String(row[idxPengimput] ?? '').trim().toUpperCase() : '') || 'PETUGAS';
    const sesiRaw =
      (idxSesi >= 0 ? String(row[idxSesi] ?? '').trim().toUpperCase() : '') || 'PAGI';
    const sesi: SessionPeriod = sesiRaw === 'SIANG' ? 'SIANG' : 'PAGI';
    const kunci = idxKunci >= 0 ? String(row[idxKunci] ?? '').trim() : '';

    sourceWajib += tabunganWajib;
    sourceReguler += tabunganReguler;
    sourcePotongan += potongan;

    // Identify student name and class from multi-column format (KELAS 1A..KELAS 6B) or generic columns
    let namaRaw = '';
    let kelasCode = '';

    for (const cc of classColIndices) {
      const cellVal = String(row[cc.idx] ?? '').trim();
      if (cellVal) {
        namaRaw = cellVal;
        kelasCode = cc.code;
        break;
      }
    }

    if (!namaRaw && idxNamaGeneric >= 0) {
      namaRaw = String(row[idxNamaGeneric] ?? '').trim();
    }
    if (!kelasCode && idxKelas >= 0) {
      kelasCode = normalizeClassCode(String(row[idxKelas] ?? ''));
    }

    const kelasRaw = kelasCode || (idxKelas >= 0 ? String(row[idxKelas] ?? '').trim() : '');
    const namaClean = cleanStudentName(namaRaw);

    const recordIssue = (
      reason: MigrationIssueRecord['REASON'],
      message: string
    ) => {
      issueWajib += tabunganWajib;
      issueReguler += tabunganReguler;
      issuePotongan += potongan;
      issues.push({
        ISSUE_ID: `MIG-${rowNumber}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        SOURCE_ROW: rowNumber,
        TIMESTAMP: timestampRaw,
        TANGGAL_TRANSAKSI: tanggalIso || tanggalRaw,
        KELAS_RAW: kelasRaw,
        NAMA_RAW: namaRaw,
        TABUNGAN_WAJIB: tabunganWajib,
        TABUNGAN_REGULER: tabunganReguler,
        POTONGAN: potongan,
        KETERANGAN: keterangan,
        PENGIMPUT: pengimput,
        SESI: sesi,
        REASON: reason,
        MESSAGE: message,
        RESOLVED: false,
      });
    };

    if (!namaClean) {
      missingStudentCount++;
      recordIssue(
        'MISSING_STUDENT',
        'Nama siswa kosong pada kolom kelas. Perlu verifikasi manual Admin.'
      );
      continue;
    }

    const matchedClass = classByCode.get(kelasCode.toUpperCase());
    if (!matchedClass) {
      recordIssue('INVALID_CLASS', `Kelas "${kelasRaw}" tidak dikenali dalam daftar 1A-6B.`);
      continue;
    }

    if (!tanggalIso) {
      recordIssue('INVALID_DATE', `Tanggal transaksi "${tanggalRaw || timestampRaw}" tidak valid.`);
      continue;
    }

    if (tabunganWajib === 0 && tabunganReguler === 0 && potongan === 0) {
      zeroRowCount++;
      recordIssue(
        'ZERO_TRANSACTION',
        'Nominal wajib, reguler, dan potongan bernilai 0. Ditandai untuk verifikasi.'
      );
      continue;
    }

    // Duplicate check: exact same timestamp+student+amounts OR same student+date+amounts+keterangan+sesi+pengimput
    // Note: some students legitimately deposit twice in a day with different amounts or sessions,
    // so we flag exact same student + date + wajib + reguler + potongan + sesi + pengimput + keterangan.
    const fp = [
      matchedClass.KELAS_ID,
      namaClean.toUpperCase(),
      tanggalIso,
      tabunganWajib,
      tabunganReguler,
      potongan,
      sesi,
      pengimput,
      keterangan.toUpperCase(),
    ].join('|');

    if (seenFingerprints.has(fp)) {
      duplicateCount++;
      recordIssue(
        'DUPLICATE',
        'Terdeteksi transaksi ganda identik (siswa, tanggal, nominal, sesi, dan petugas sama).'
      );
      continue;
    }
    seenFingerprints.add(fp);

    validWajib += tabunganWajib;
    validReguler += tabunganReguler;
    validPotongan += potongan;

    const studentKey = `${matchedClass.KELAS_ID}::${namaClean.toUpperCase()}`;
    if (!uniqueStudentMap.has(studentKey)) {
      uniqueStudentMap.set(studentKey, {
        nama: namaClean,
        kelasId: matchedClass.KELAS_ID,
        kelasNama: matchedClass.NAMA_KELAS,
      });
    }

    validRows.push({
      rowNumber,
      timestampRaw,
      tanggalRaw,
      tanggalIso,
      kelasCode: matchedClass.NAMA_KELAS,
      kelasId: matchedClass.KELAS_ID,
      namaRaw,
      namaClean,
      tabunganWajib,
      tabunganReguler,
      potongan,
      keterangan,
      pengimput,
      sesi,
      kunci,
    });
  }

  return {
    sourceName,
    detectedHeaders: headers,
    mappedColumns,
    totalRows: matrix.length - 1,
    validRows,
    issues,
    uniqueStudentsPreview: Array.from(uniqueStudentMap.values()).sort((a, b) =>
      a.kelasNama === b.kelasNama
        ? a.nama.localeCompare(b.nama)
        : a.kelasNama.localeCompare(b.kelasNama)
    ),
    reconciliation: {
      sourceWajib,
      sourceReguler,
      sourcePotongan,
      validWajib,
      validReguler,
      validPotongan,
      issueWajib,
      issueReguler,
      issuePotongan,
      duplicateCount,
      missingStudentCount,
      zeroRowCount,
    },
  };
}

export function buildImportedEntities(
  preview: ParsedMigrationPreview,
  existingStudents: StudentRecord[],
  existingTransactions: TransactionRecord[],
  nowIso: string
): {
  newStudents: StudentRecord[];
  newTransactions: TransactionRecord[];
  summary: MigrationSummary;
} {
  const studentIndex = new Map<string, StudentRecord>();
  for (const s of existingStudents) {
    studentIndex.set(`${s.KELAS_ID}::${s.NAMA_SISWA.toUpperCase()}`, s);
  }

  const existingTxFingerprints = new Set<string>();
  for (const t of existingTransactions) {
    if (t.STATUS === 'BATAL') continue;
    existingTxFingerprints.add(
      [
        t.KELAS_ID,
        t.SISWA_ID,
        t.TANGGAL_TRANSAKSI,
        t.TABUNGAN_WAJIB,
        t.TABUNGAN_REGULER,
        t.POTONGAN,
        t.SESI,
        t.KETERANGAN.toUpperCase(),
      ].join('|')
    );
  }

  const newStudents: StudentRecord[] = [];
  const newTransactions: TransactionRecord[] = [];

  let studentSeq = existingStudents.length + 1;
  let txSeq = existingTransactions.length + 1;
  let extraSkippedDuplicates = 0;
  let importedWajib = 0;
  let importedReguler = 0;
  let importedPotongan = 0;

  for (const row of preview.validRows) {
    const sKey = `${row.kelasId}::${row.namaClean.toUpperCase()}`;
    let student = studentIndex.get(sKey);
    if (!student) {
      const siswaId = `SIS-${String(studentSeq).padStart(4, '0')}`;
      studentSeq++;
      student = {
        SISWA_ID: siswaId,
        NIS: '', // Explicitly left blank — leading Excel numbers are NOT NIS
        NISN: '',
        NAMA_SISWA: row.namaClean,
        KELAS_ID: row.kelasId,
        NAMA_AYAH: '',
        NAMA_IBU: '',
        NO_HP_ORANG_TUA: '',
        STATUS: 'AKTIF',
        CREATED_AT: nowIso,
        UPDATED_AT: nowIso,
      };
      studentIndex.set(sKey, student);
      newStudents.push(student);
    }

    const txFp = [
      row.kelasId,
      student.SISWA_ID,
      row.tanggalIso,
      row.tabunganWajib,
      row.tabunganReguler,
      row.potongan,
      row.sesi,
      row.keterangan.toUpperCase(),
    ].join('|');

    if (existingTxFingerprints.has(txFp)) {
      extraSkippedDuplicates++;
      continue;
    }
    existingTxFingerprints.add(txFp);

    const totalKredit = row.tabunganWajib + row.tabunganReguler;
    const totalDebit = row.potongan;
    const saldoDampak = totalKredit - totalDebit;

    const txId = `TRX-${row.tanggalIso.replace(/-/g, '')}-${String(txSeq).padStart(5, '0')}`;
    txSeq++;

    importedWajib += row.tabunganWajib;
    importedReguler += row.tabunganReguler;
    importedPotongan += row.potongan;

    newTransactions.push({
      TRANSAKSI_ID: txId,
      TIMESTAMP: row.timestampRaw || nowIso,
      TANGGAL_TRANSAKSI: row.tanggalIso,
      SISWA_ID: student.SISWA_ID,
      KELAS_ID: row.kelasId,
      JENIS_TRANSAKSI: 'SETORAN',
      TABUNGAN_WAJIB: row.tabunganWajib,
      TABUNGAN_REGULER: row.tabunganReguler,
      POTONGAN: row.potongan,
      JUMLAH_PENARIKAN: 0,
      TOTAL_KREDIT: totalKredit,
      TOTAL_DEBIT: totalDebit,
      SALDO_DAMPAK: saldoDampak,
      KETERANGAN: row.keterangan,
      PENGIMPUT_ID: `PTG-${row.pengimput.replace(/[^A-Z0-9]/g, '') || 'SYSTEM'}`,
      PENGIMPUT_NAMA: row.pengimput,
      SESI: row.sesi,
      STATUS: 'AKTIF',
      REFERENSI_ID: `MIG-ROW-${row.rowNumber}`,
      CREATED_AT: nowIso,
      UPDATED_AT: nowIso,
    });
  }

  const summary: MigrationSummary = {
    LAST_IMPORTED_AT: nowIso,
    SOURCE_FILE: preview.sourceName,
    TOTAL_SOURCE_ROWS: preview.totalRows,
    IMPORTED_ROWS: newTransactions.length,
    SKIPPED_ROWS: preview.issues.length + extraSkippedDuplicates,
    DUPLICATE_ROWS: preview.reconciliation.duplicateCount + extraSkippedDuplicates,
    MISSING_STUDENT_ROWS: preview.reconciliation.missingStudentCount,
    SOURCE_WAJIB_TOTAL: preview.reconciliation.sourceWajib,
    SOURCE_REGULER_TOTAL: preview.reconciliation.sourceReguler,
    SOURCE_POTONGAN_TOTAL: preview.reconciliation.sourcePotongan,
    IMPORTED_WAJIB_TOTAL: importedWajib,
    IMPORTED_REGULER_TOTAL: importedReguler,
    IMPORTED_POTONGAN_TOTAL: importedPotongan,
    UNIQUE_STUDENTS_CREATED: newStudents.length,
  };

  return { newStudents, newTransactions, summary };
}
