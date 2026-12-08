import {
  computeAllStudentBalances,
  getAccessibleClassIds,
  getAccessibleStudentIds,
} from './db.ts';
import type { SitabDatabase, TransactionRecord, UserRecord } from './types.ts';

const ACADEMIC_MONTHS = [
  { key: '10', label: 'Oktober' },
  { key: '11', label: 'November' },
  { key: '12', label: 'Desember' },
  { key: '01', label: 'Januari' },
  { key: '02', label: 'Februari' },
  { key: '03', label: 'Maret' },
  { key: '04', label: 'April' },
  { key: '05', label: 'Mei' },
  { key: '06', label: 'Juni' },
];

export interface ReportFilter {
  dateFrom?: string;
  dateTo?: string;
  month?: string; // YYYY-MM or MM
  kelasId?: string;
  siswaId?: string;
  sesi?: string;
}

function filterTransactions(
  db: SitabDatabase,
  user: UserRecord,
  filter: ReportFilter
): TransactionRecord[] {
  const allowedStudents = getAccessibleStudentIds(db, user);
  const allowedClasses = getAccessibleClassIds(db, user);

  return db.TRANSAKSI.filter((tx) => {
    if (tx.STATUS !== 'AKTIF') return false;
    if (allowedStudents && !allowedStudents.has(tx.SISWA_ID)) return false;
    if (allowedClasses && !allowedClasses.has(tx.KELAS_ID)) return false;
    if (filter.kelasId && tx.KELAS_ID !== filter.kelasId) return false;
    if (filter.siswaId && tx.SISWA_ID !== filter.siswaId) return false;
    if (filter.sesi && tx.SESI !== filter.sesi) return false;
    if (filter.dateFrom && tx.TANGGAL_TRANSAKSI < filter.dateFrom) return false;
    if (filter.dateTo && tx.TANGGAL_TRANSAKSI > filter.dateTo) return false;
    if (filter.month) {
      if (filter.month.length === 7) {
        if (!tx.TANGGAL_TRANSAKSI.startsWith(filter.month)) return false;
      } else if (filter.month.length === 2) {
        if (tx.TANGGAL_TRANSAKSI.slice(5, 7) !== filter.month) return false;
      }
    }
    return true;
  });
}

export function buildDailyRecapReport(db: SitabDatabase, user: UserRecord, filter: ReportFilter) {
  const txs = filterTransactions(db, user, filter);
  const byDate = new Map<
    string,
    {
      tanggal: string;
      jumlahTransaksi: number;
      pagiCount: number;
      siangCount: number;
      pagiTotal: number;
      siangTotal: number;
      wajib: number;
      reguler: number;
      potongan: number;
      penarikan: number;
      saldoNetto: number;
    }
  >();

  for (const tx of txs) {
    let row = byDate.get(tx.TANGGAL_TRANSAKSI);
    if (!row) {
      row = {
        tanggal: tx.TANGGAL_TRANSAKSI,
        jumlahTransaksi: 0,
        pagiCount: 0,
        siangCount: 0,
        pagiTotal: 0,
        siangTotal: 0,
        wajib: 0,
        reguler: 0,
        potongan: 0,
        penarikan: 0,
        saldoNetto: 0,
      };
      byDate.set(tx.TANGGAL_TRANSAKSI, row);
    }
    row.jumlahTransaksi += 1;
    if (tx.SESI === 'SIANG') {
      row.siangCount += 1;
      row.siangTotal += tx.SALDO_DAMPAK;
    } else {
      row.pagiCount += 1;
      row.pagiTotal += tx.SALDO_DAMPAK;
    }
    row.wajib += tx.TABUNGAN_WAJIB;
    row.reguler += tx.TABUNGAN_REGULER;
    row.potongan += tx.POTONGAN;
    row.penarikan += tx.JUMLAH_PENARIKAN;
    row.saldoNetto += tx.SALDO_DAMPAK;
  }

  const rows = Array.from(byDate.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  const totals = rows.reduce(
    (acc, r) => ({
      jumlahTransaksi: acc.jumlahTransaksi + r.jumlahTransaksi,
      pagiCount: acc.pagiCount + r.pagiCount,
      siangCount: acc.siangCount + r.siangCount,
      pagiTotal: acc.pagiTotal + r.pagiTotal,
      siangTotal: acc.siangTotal + r.siangTotal,
      wajib: acc.wajib + r.wajib,
      reguler: acc.reguler + r.reguler,
      potongan: acc.potongan + r.potongan,
      penarikan: acc.penarikan + r.penarikan,
      saldoNetto: acc.saldoNetto + r.saldoNetto,
    }),
    {
      jumlahTransaksi: 0,
      pagiCount: 0,
      siangCount: 0,
      pagiTotal: 0,
      siangTotal: 0,
      wajib: 0,
      reguler: 0,
      potongan: 0,
      penarikan: 0,
      saldoNetto: 0,
    }
  );

  return { rows, totals };
}

export function buildSortedDateReport(db: SitabDatabase, user: UserRecord, filter: ReportFilter) {
  const txs = filterTransactions(db, user, filter).sort((a, b) =>
    a.TANGGAL_TRANSAKSI === b.TANGGAL_TRANSAKSI
      ? a.TRANSAKSI_ID.localeCompare(b.TRANSAKSI_ID)
      : a.TANGGAL_TRANSAKSI.localeCompare(b.TANGGAL_TRANSAKSI)
  );
  const studentMap = new Map(db.SISWA.map((s) => [s.SISWA_ID, s]));
  const classMap = new Map(db.KELAS.map((k) => [k.KELAS_ID, k]));
  const userMap = new Map(db.USERS.map((u) => [u.USER_ID, u.NAMA_LENGKAP]));

  const rows = txs.map((tx) => ({
    transaksiId: tx.TRANSAKSI_ID,
    tanggal: tx.TANGGAL_TRANSAKSI,
    timestamp: tx.TIMESTAMP,
    siswaId: tx.SISWA_ID,
    namaSiswa: studentMap.get(tx.SISWA_ID)?.NAMA_SISWA || '-',
    kelasNama: classMap.get(tx.KELAS_ID)?.NAMA_KELAS || '-',
    jenis: tx.JENIS_TRANSAKSI,
    wajib: tx.TABUNGAN_WAJIB,
    reguler: tx.TABUNGAN_REGULER,
    potongan: tx.POTONGAN,
    penarikan: tx.JUMLAH_PENARIKAN,
    saldoDampak: tx.SALDO_DAMPAK,
    keterangan: tx.KETERANGAN,
    pengimput: tx.PENGIMPUT_NAMA || userMap.get(tx.PENGIMPUT_ID) || tx.PENGIMPUT_ID,
    sesi: tx.SESI,
  }));

  const totals = rows.reduce(
    (acc, r) => ({
      count: acc.count + 1,
      wajib: acc.wajib + r.wajib,
      reguler: acc.reguler + r.reguler,
      potongan: acc.potongan + r.potongan,
      penarikan: acc.penarikan + r.penarikan,
      saldoDampak: acc.saldoDampak + r.saldoDampak,
    }),
    { count: 0, wajib: 0, reguler: 0, potongan: 0, penarikan: 0, saldoDampak: 0 }
  );

  return { rows, totals };
}

export function buildMonthlyRecapReport(db: SitabDatabase, user: UserRecord, filter: ReportFilter) {
  const txs = filterTransactions(db, user, { ...filter, month: undefined });
  const monthBuckets = new Map<
    string,
    {
      monthKey: string;
      label: string;
      jumlahTransaksi: number;
      wajib: number;
      reguler: number;
      potongan: number;
      penarikan: number;
      pagiNetto: number;
      siangNetto: number;
      pagiCount: number;
      siangCount: number;
      saldoNetto: number;
    }
  >();

  for (const m of ACADEMIC_MONTHS) {
    monthBuckets.set(m.key, {
      monthKey: m.key,
      label: m.label,
      jumlahTransaksi: 0,
      wajib: 0,
      reguler: 0,
      potongan: 0,
      penarikan: 0,
      pagiNetto: 0,
      siangNetto: 0,
      pagiCount: 0,
      siangCount: 0,
      saldoNetto: 0,
    });
  }

  for (const tx of txs) {
    const mm = tx.TANGGAL_TRANSAKSI.slice(5, 7);
    let bucket = monthBuckets.get(mm);
    if (!bucket) {
      bucket = {
        monthKey: mm,
        label: `Bulan ${mm}`,
        jumlahTransaksi: 0,
        wajib: 0,
        reguler: 0,
        potongan: 0,
        penarikan: 0,
        pagiNetto: 0,
        siangNetto: 0,
        pagiCount: 0,
        siangCount: 0,
        saldoNetto: 0,
      };
      monthBuckets.set(mm, bucket);
    }
    bucket.jumlahTransaksi += 1;
    bucket.wajib += tx.TABUNGAN_WAJIB;
    bucket.reguler += tx.TABUNGAN_REGULER;
    bucket.potongan += tx.POTONGAN;
    bucket.penarikan += tx.JUMLAH_PENARIKAN;
    bucket.saldoNetto += tx.SALDO_DAMPAK;
    if (tx.SESI === 'SIANG') {
      bucket.siangCount += 1;
      bucket.siangNetto += tx.SALDO_DAMPAK;
    } else {
      bucket.pagiCount += 1;
      bucket.pagiNetto += tx.SALDO_DAMPAK;
    }
  }

  const rows = Array.from(monthBuckets.values());
  const totals = rows.reduce(
    (acc, r) => ({
      jumlahTransaksi: acc.jumlahTransaksi + r.jumlahTransaksi,
      wajib: acc.wajib + r.wajib,
      reguler: acc.reguler + r.reguler,
      potongan: acc.potongan + r.potongan,
      penarikan: acc.penarikan + r.penarikan,
      pagiNetto: acc.pagiNetto + r.pagiNetto,
      siangNetto: acc.siangNetto + r.siangNetto,
      saldoNetto: acc.saldoNetto + r.saldoNetto,
    }),
    {
      jumlahTransaksi: 0,
      wajib: 0,
      reguler: 0,
      potongan: 0,
      penarikan: 0,
      pagiNetto: 0,
      siangNetto: 0,
      saldoNetto: 0,
    }
  );

  return { rows, totals };
}

export function buildStudentMonthlyRecapReport(
  db: SitabDatabase,
  user: UserRecord,
  filter: ReportFilter
) {
  const allowedStudents = getAccessibleStudentIds(db, user);
  const allowedClasses = getAccessibleClassIds(db, user);
  const classMap = new Map(db.KELAS.map((k) => [k.KELAS_ID, k]));
  const txs = filterTransactions(db, user, filter);

  const students = db.SISWA.filter((s) => {
    if (allowedStudents && !allowedStudents.has(s.SISWA_ID)) return false;
    if (allowedClasses && !allowedClasses.has(s.KELAS_ID)) return false;
    if (filter.kelasId && s.KELAS_ID !== filter.kelasId) return false;
    if (filter.siswaId && s.SISWA_ID !== filter.siswaId) return false;
    return true;
  });

  const txByStudent = new Map<string, TransactionRecord[]>();
  for (const tx of txs) {
    const arr = txByStudent.get(tx.SISWA_ID) || [];
    arr.push(tx);
    txByStudent.set(tx.SISWA_ID, arr);
  }

  const allBalances = computeAllStudentBalances(db);

  const rows = students
    .map((s) => {
      const list = txByStudent.get(s.SISWA_ID) || [];
      let wajib = 0;
      let reguler = 0;
      let potongan = 0;
      let penarikan = 0;
      const perMonth: Record<string, number> = {};
      for (const m of ACADEMIC_MONTHS) perMonth[m.key] = 0;

      for (const tx of list) {
        wajib += tx.TABUNGAN_WAJIB;
        reguler += tx.TABUNGAN_REGULER;
        potongan += tx.POTONGAN;
        penarikan += tx.JUMLAH_PENARIKAN;
        const mm = tx.TANGGAL_TRANSAKSI.slice(5, 7);
        perMonth[mm] = (perMonth[mm] || 0) + tx.SALDO_DAMPAK;
      }

      const saldoPeriode = wajib + reguler - potongan - penarikan;
      const saldoKumulatif = allBalances.get(s.SISWA_ID)?.SALDO_AKHIR || 0;

      return {
        siswaId: s.SISWA_ID,
        nis: s.NIS,
        namaSiswa: s.NAMA_SISWA,
        kelasId: s.KELAS_ID,
        kelasNama: classMap.get(s.KELAS_ID)?.NAMA_KELAS || '-',
        jumlahTransaksi: list.length,
        wajib,
        reguler,
        potongan,
        penarikan,
        saldoPeriode,
        saldoKumulatif,
        perMonth,
      };
    })
    .sort((a, b) =>
      a.kelasNama === b.kelasNama
        ? a.namaSiswa.localeCompare(b.namaSiswa)
        : a.kelasNama.localeCompare(b.kelasNama)
    );

  const totals = rows.reduce(
    (acc, r) => ({
      jumlahSiswa: acc.jumlahSiswa + 1,
      jumlahTransaksi: acc.jumlahTransaksi + r.jumlahTransaksi,
      wajib: acc.wajib + r.wajib,
      reguler: acc.reguler + r.reguler,
      potongan: acc.potongan + r.potongan,
      penarikan: acc.penarikan + r.penarikan,
      saldoPeriode: acc.saldoPeriode + r.saldoPeriode,
      saldoKumulatif: acc.saldoKumulatif + r.saldoKumulatif,
    }),
    {
      jumlahSiswa: 0,
      jumlahTransaksi: 0,
      wajib: 0,
      reguler: 0,
      potongan: 0,
      penarikan: 0,
      saldoPeriode: 0,
      saldoKumulatif: 0,
    }
  );

  return { months: ACADEMIC_MONTHS, rows, totals };
}

export function buildIndividualStudentReport(
  db: SitabDatabase,
  user: UserRecord,
  siswaId: string,
  filter: ReportFilter
) {
  const allowedStudents = getAccessibleStudentIds(db, user);
  if (allowedStudents && !allowedStudents.has(siswaId)) {
    return null;
  }

  const student = db.SISWA.find((s) => s.SISWA_ID === siswaId);
  if (!student) return null;

  const kelas = db.KELAS.find((k) => k.KELAS_ID === student.KELAS_ID);
  const userMap = new Map(db.USERS.map((u) => [u.USER_ID, u.NAMA_LENGKAP]));

  const allTxs = db.TRANSAKSI.filter(
    (t) => t.SISWA_ID === siswaId && t.STATUS === 'AKTIF'
  ).sort((a, b) =>
    a.TANGGAL_TRANSAKSI === b.TANGGAL_TRANSAKSI
      ? a.TRANSAKSI_ID.localeCompare(b.TRANSAKSI_ID)
      : a.TANGGAL_TRANSAKSI.localeCompare(b.TANGGAL_TRANSAKSI)
  );

  let runningBalance = 0;
  const ledgerWithBalance = allTxs.map((tx) => {
    runningBalance += tx.SALDO_DAMPAK;
    return {
      transaksiId: tx.TRANSAKSI_ID,
      tanggal: tx.TANGGAL_TRANSAKSI,
      timestamp: tx.TIMESTAMP,
      jenis: tx.JENIS_TRANSAKSI,
      wajib: tx.TABUNGAN_WAJIB,
      reguler: tx.TABUNGAN_REGULER,
      potongan: tx.POTONGAN,
      penarikan: tx.JUMLAH_PENARIKAN,
      saldoDampak: tx.SALDO_DAMPAK,
      saldoBerjalan: runningBalance,
      keterangan: tx.KETERANGAN,
      pengimput: tx.PENGIMPUT_NAMA || userMap.get(tx.PENGIMPUT_ID) || tx.PENGIMPUT_ID,
      sesi: tx.SESI,
    };
  });

  const filteredLedger = ledgerWithBalance.filter((row) => {
    if (filter.dateFrom && row.tanggal < filter.dateFrom) return false;
    if (filter.dateTo && row.tanggal > filter.dateTo) return false;
    if (filter.month) {
      if (filter.month.length === 7 && !row.tanggal.startsWith(filter.month)) return false;
      if (filter.month.length === 2 && row.tanggal.slice(5, 7) !== filter.month) return false;
    }
    return true;
  });

  const summary = filteredLedger.reduce(
    (acc, r) => ({
      totalWajib: acc.totalWajib + r.wajib,
      totalReguler: acc.totalReguler + r.reguler,
      totalPotongan: acc.totalPotongan + r.potongan,
      totalPenarikan: acc.totalPenarikan + r.penarikan,
      saldoPeriode: acc.saldoPeriode + r.saldoDampak,
    }),
    { totalWajib: 0, totalReguler: 0, totalPotongan: 0, totalPenarikan: 0, saldoPeriode: 0 }
  );

  return {
    student: {
      ...student,
      KELAS_NAMA: kelas?.NAMA_KELAS || '-',
    },
    saldoAkhirTotal: runningBalance,
    summary,
    ledger: filteredLedger,
  };
}
