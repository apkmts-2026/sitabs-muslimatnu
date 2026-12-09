import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { hashPassword } from './auth.ts';
import { analyzeMatrixRows, buildImportedEntities, parseCsvText } from './csvImporter.ts';
import type {
  AuditLogRecord,
  BackupMetaRecord,
  ClassRecord,
  SitabDatabase,
  StudentRecord,
  TransactionRecord,
  UserRecord,
} from './types.ts';

const WORKSPACE_DATA_DIR = path.resolve(process.cwd(), 'data');
const TMP_DATA_DIR = path.resolve('/tmp', 'sitab-data');

function isDirectoryWritable(dir: string): boolean {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const probe = path.join(dir, `.write-test-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolveWritableDataDir(): string {
  const envDir = process.env.SITAB_DATA_DIR?.trim();
  if (envDir) {
    const resolvedEnvDir = path.resolve(envDir);
    if (isDirectoryWritable(resolvedEnvDir)) {
      return resolvedEnvDir;
    }
  }
  if (isDirectoryWritable(WORKSPACE_DATA_DIR)) {
    return WORKSPACE_DATA_DIR;
  }
  // Container filesystem or workspace data/ is read-only (e.g. non-root user in shared preview).
  // Copy existing bundled sitab-db.json & logo into writable /tmp/sitab-data so login & writes work seamlessly.
  if (!fs.existsSync(TMP_DATA_DIR)) {
    fs.mkdirSync(TMP_DATA_DIR, { recursive: true });
  }
  const bundledDb = path.join(WORKSPACE_DATA_DIR, 'sitab-db.json');
  const tmpDb = path.join(TMP_DATA_DIR, 'sitab-db.json');
  if (fs.existsSync(bundledDb) && !fs.existsSync(tmpDb)) {
    try {
      fs.copyFileSync(bundledDb, tmpDb);
    } catch {
      // Ignore copy errors and allow fresh setup
    }
  }
  for (const ext of ['png', 'jpg', 'webp']) {
    const bundledLogo = path.join(WORKSPACE_DATA_DIR, `school-logo.${ext}`);
    const tmpLogo = path.join(TMP_DATA_DIR, `school-logo.${ext}`);
    if (fs.existsSync(bundledLogo) && !fs.existsSync(tmpLogo)) {
      try {
        fs.copyFileSync(bundledLogo, tmpLogo);
      } catch {
        // Ignore logo copy errors
      }
    }
  }
  return TMP_DATA_DIR;
}

const DATA_DIR = resolveWritableDataDir();
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_FILE = path.join(DATA_DIR, 'sitab-db.json');

export function getWritableDataDir(): string {
  return DATA_DIR;
}

export function getWorkspaceDataDir(): string {
  return WORKSPACE_DATA_DIR;
}

function resolveDefaultCsvFile(): string {
  const candidates = [
    path.resolve(
      process.cwd(),
      'public/assets/aistudio/Salinan_TRANSAKSI_TABUNGAN_MI_MUSLIMAT_NU_fd82f8f4'
    ),
    path.resolve(
      process.cwd(),
      'dist/assets/aistudio/Salinan_TRANSAKSI_TABUNGAN_MI_MUSLIMAT_NU_fd82f8f4'
    ),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

const DEFAULT_CSV_FILE = resolveDefaultCsvFile();

export const INITIAL_CLASSES: ClassRecord[] = [
  { KELAS_ID: 'KLS-1A', NAMA_KELAS: '1A', TINGKAT: 1, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-1B', NAMA_KELAS: '1B', TINGKAT: 1, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-2A', NAMA_KELAS: '2A', TINGKAT: 2, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-2B', NAMA_KELAS: '2B', TINGKAT: 2, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-3', NAMA_KELAS: '3', TINGKAT: 3, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-4', NAMA_KELAS: '4', TINGKAT: 4, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-5A', NAMA_KELAS: '5A', TINGKAT: 5, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-5B', NAMA_KELAS: '5B', TINGKAT: 5, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-6A', NAMA_KELAS: '6A', TINGKAT: 6, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
  { KELAS_ID: 'KLS-6B', NAMA_KELAS: '6B', TINGKAT: 6, WALI_KELAS_ID: '', STATUS: 'AKTIF' },
];

export function nowJakartaIso(): string {
  // Format current timestamp in Asia/Jakarta (WIB, UTC+7)
  const now = new Date();
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}+07:00`;
}

export function todayJakartaDate(): string {
  return nowJakartaIso().slice(0, 10);
}

// Promise-based mutex lock mimicking Google Apps Script LockService
let lockChain: Promise<void> = Promise.resolve();
export async function withDbLock<T>(fn: () => Promise<T> | T): Promise<T> {
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = lockChain;
  lockChain = prev.then(() => next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

let dbCache: SitabDatabase | null = null;

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function createEmptyDatabase(): SitabDatabase {
  return {
    USERS: [],
    KELAS: INITIAL_CLASSES.map((c) => ({ ...c })),
    SISWA: [],
    ORANG_TUA: [],
    RELASI_ORANG_TUA: [],
    TRANSAKSI: [],
    PENGAJUAN_PENARIKAN: [],
    PENGATURAN: [
      {
        SETTING_KEY: 'NAMA_SEKOLAH',
        SETTING_VALUE: 'MI MUSLIMAT NU',
        KETERANGAN: 'Nama resmi madrasah/sekolah',
      },
      {
        SETTING_KEY: 'ALAMAT_SEKOLAH',
        SETTING_VALUE: 'Jl. Pendidikan Islam No. 1, Indonesia',
        KETERANGAN: 'Alamat lengkap madrasah untuk kop laporan dan bukti transaksi',
      },
      {
        SETTING_KEY: 'KEPALA_SEKOLAH',
        SETTING_VALUE: 'Kepala Madrasah MI Muslimat NU',
        KETERANGAN: 'Nama penandatangan resmi laporan tabungan',
      },
      {
        SETTING_KEY: 'TAHUN_PELAJARAN',
        SETTING_VALUE: '2026/2027',
        KETERANGAN: 'Tahun pelajaran aktif',
      },
      {
        SETTING_KEY: 'NOMINAL_WAJIB_DEFAULT',
        SETTING_VALUE: '2000',
        KETERANGAN: 'Nominal tabungan wajib standar per setoran (IDR)',
      },
      {
        SETTING_KEY: 'ZONA_WAKTU',
        SETTING_VALUE: 'Asia/Jakarta',
        KETERANGAN: 'Zona waktu pencatatan transaksi',
      },
      {
        SETTING_KEY: 'MATA_UANG',
        SETTING_VALUE: 'IDR',
        KETERANGAN: 'Mata uang resmi (Rupiah)',
      },
      {
        SETTING_KEY: 'SESI_AKTIF',
        SETTING_VALUE: 'PAGI,SIANG',
        KETERANGAN: 'Daftar sesi pelayanan tabungan',
      },
      {
        SETTING_KEY: 'GAS_WEBAPP_URL',
        SETTING_VALUE: '',
        KETERANGAN: 'URL Web App Google Apps Script (opsional jika disinkronkan ke Google Spreadsheet)',
      },
    ],
    AUDIT_LOG: [],
    MIGRATION_ISSUES: [],
    MIGRATION_SUMMARY: null,
    BACKUPS: [],
  };
}

export function saveDatabase(db: SitabDatabase): void {
  dbCache = db;
  const payload = JSON.stringify(db, null, 2);
  try {
    ensureDirectories();
    const tempFile = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tempFile, payload, 'utf8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (primaryErr) {
    try {
      if (!fs.existsSync(TMP_DATA_DIR)) {
        fs.mkdirSync(TMP_DATA_DIR, { recursive: true });
      }
      const fallbackDb = path.join(TMP_DATA_DIR, 'sitab-db.json');
      const fallbackTmp = `${fallbackDb}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(fallbackTmp, payload, 'utf8');
      fs.renameSync(fallbackTmp, fallbackDb);
    } catch (fallbackErr) {
      console.error('SITAB saveDatabase error:', primaryErr, fallbackErr);
    }
  }
}

export function appendAuditLog(
  db: SitabDatabase,
  entry: {
    userId: string;
    username: string;
    aktivitas: string;
    modul: string;
    referensi: string;
    keterangan: string;
  }
): AuditLogRecord {
  const record: AuditLogRecord = {
    LOG_ID: `LOG-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    TIMESTAMP: nowJakartaIso(),
    USER_ID: entry.userId,
    USERNAME: entry.username,
    AKTIVITAS: entry.aktivitas,
    MODUL: entry.modul,
    REFERENSI: entry.referensi,
    KETERANGAN: entry.keterangan,
  };
  db.AUDIT_LOG.unshift(record);
  // Keep latest 5,000 logs to preserve speed
  if (db.AUDIT_LOG.length > 5000) {
    db.AUDIT_LOG = db.AUDIT_LOG.slice(0, 5000);
  }
  return record;
}

export function getDefaultCsvPath(): string {
  return DEFAULT_CSV_FILE;
}

export function setupDatabase(): SitabDatabase {
  ensureDirectories();

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as SitabDatabase;
      dbCache = parsed;
      // Ensure env-configured admin exists if SITAB_ADMIN_PASSWORD is set and no admin exists yet
      maybeSeedEnvAdmin(dbCache);
      return dbCache;
    } catch {
      // Fall through to clean setup if file was corrupted
    }
  }

  const db = createEmptyDatabase();
  const now = nowJakartaIso();

  // If SITAB_ADMIN_PASSWORD is provided via environment secret, create initial Admin account
  maybeSeedEnvAdmin(db);

  // Auto-load the real attached MI Muslimat NU dataset on initial setup so the system starts with real school records
  if (fs.existsSync(DEFAULT_CSV_FILE)) {
    const csvContent = fs.readFileSync(DEFAULT_CSV_FILE, 'utf8');
    const matrix = parseCsvText(csvContent);
    const preview = analyzeMatrixRows(matrix, 'Salinan TRANSAKSI TABUNGAN MI MUSLIMAT NU.csv', db.KELAS);
    const imported = buildImportedEntities(preview, db.SISWA, db.TRANSAKSI, now);
    db.SISWA.push(...imported.newStudents);
    db.TRANSAKSI.push(...imported.newTransactions);
    db.MIGRATION_ISSUES = preview.issues;
    db.MIGRATION_SUMMARY = imported.summary;

    appendAuditLog(db, {
      userId: 'SYSTEM',
      username: 'SYSTEM',
      aktivitas: 'SETUP_DATABASE_DAN_MIGRASI_AWAL',
      modul: 'MIGRASI',
      referensi: 'Salinan TRANSAKSI TABUNGAN MI MUSLIMAT NU.csv',
      keterangan: `Inisialisasi database selesai: ${imported.newStudents.length} siswa dan ${imported.newTransactions.length} transaksi valid dimuat (${preview.issues.length} baris ditandai untuk verifikasi).`,
    });
  }

  saveDatabase(db);
  return db;
}

function maybeSeedEnvAdmin(db: SitabDatabase): void {
  const hasAdmin = db.USERS.some((u) => u.ROLE === 'ADMIN' && u.STATUS === 'AKTIF');
  const envAdminPass = process.env.SITAB_ADMIN_PASSWORD?.trim();
  if (!hasAdmin && envAdminPass && envAdminPass.length >= 6) {
    const now = nowJakartaIso();
    const { hash, salt } = hashPassword(envAdminPass);
    const adminUser: UserRecord = {
      USER_ID: 'USR-ADMIN-001',
      USERNAME: 'admin',
      PASSWORD_HASH: hash,
      SALT: salt,
      NAMA_LENGKAP: 'Administrator SITAB MI Muslimat NU',
      ROLE: 'ADMIN',
      STATUS: 'AKTIF',
      EMAIL: 'admin@mimuslimatnu.sch.id',
      TERAKHIR_LOGIN: '',
      CREATED_AT: now,
      UPDATED_AT: now,
      MUST_CHANGE_PASSWORD: false,
    };
    db.USERS.push(adminUser);
    saveDatabase(db);
  }
}

export function getDb(): SitabDatabase {
  if (!dbCache) {
    return setupDatabase();
  }
  return dbCache;
}

export interface StudentBalanceSummary {
  SISWA_ID: string;
  TOTAL_WAJIB: number;
  TOTAL_REGULER: number;
  TOTAL_KREDIT: number;
  TOTAL_POTONGAN: number;
  TOTAL_PENARIKAN: number;
  SALDO_AKHIR: number;
  JUMLAH_TRANSAKSI: number;
  TRANSAKSI_TERAKHIR: string;
}

export function computeAllStudentBalances(db: SitabDatabase): Map<string, StudentBalanceSummary> {
  const map = new Map<string, StudentBalanceSummary>();

  for (const s of db.SISWA) {
    map.set(s.SISWA_ID, {
      SISWA_ID: s.SISWA_ID,
      TOTAL_WAJIB: 0,
      TOTAL_REGULER: 0,
      TOTAL_KREDIT: 0,
      TOTAL_POTONGAN: 0,
      TOTAL_PENARIKAN: 0,
      SALDO_AKHIR: 0,
      JUMLAH_TRANSAKSI: 0,
      TRANSAKSI_TERAKHIR: '',
    });
  }

  for (const tx of db.TRANSAKSI) {
    if (tx.STATUS !== 'AKTIF') continue;
    let entry = map.get(tx.SISWA_ID);
    if (!entry) {
      entry = {
        SISWA_ID: tx.SISWA_ID,
        TOTAL_WAJIB: 0,
        TOTAL_REGULER: 0,
        TOTAL_KREDIT: 0,
        TOTAL_POTONGAN: 0,
        TOTAL_PENARIKAN: 0,
        SALDO_AKHIR: 0,
        JUMLAH_TRANSAKSI: 0,
        TRANSAKSI_TERAKHIR: '',
      };
      map.set(tx.SISWA_ID, entry);
    }

    entry.TOTAL_WAJIB += tx.TABUNGAN_WAJIB;
    entry.TOTAL_REGULER += tx.TABUNGAN_REGULER;
    entry.TOTAL_KREDIT += tx.TABUNGAN_WAJIB + tx.TABUNGAN_REGULER;
    entry.TOTAL_POTONGAN += tx.POTONGAN;
    entry.TOTAL_PENARIKAN += tx.JUMLAH_PENARIKAN;
    entry.SALDO_AKHIR =
      entry.TOTAL_WAJIB + entry.TOTAL_REGULER - entry.TOTAL_POTONGAN - entry.TOTAL_PENARIKAN;
    entry.JUMLAH_TRANSAKSI += 1;
    if (!entry.TRANSAKSI_TERAKHIR || tx.TANGGAL_TRANSAKSI > entry.TRANSAKSI_TERAKHIR) {
      entry.TRANSAKSI_TERAKHIR = tx.TANGGAL_TRANSAKSI;
    }
  }

  return map;
}

export function computeSingleStudentBalance(db: SitabDatabase, siswaId: string): StudentBalanceSummary {
  const summary: StudentBalanceSummary = {
    SISWA_ID: siswaId,
    TOTAL_WAJIB: 0,
    TOTAL_REGULER: 0,
    TOTAL_KREDIT: 0,
    TOTAL_POTONGAN: 0,
    TOTAL_PENARIKAN: 0,
    SALDO_AKHIR: 0,
    JUMLAH_TRANSAKSI: 0,
    TRANSAKSI_TERAKHIR: '',
  };

  for (const tx of db.TRANSAKSI) {
    if (tx.STATUS !== 'AKTIF' || tx.SISWA_ID !== siswaId) continue;
    summary.TOTAL_WAJIB += tx.TABUNGAN_WAJIB;
    summary.TOTAL_REGULER += tx.TABUNGAN_REGULER;
    summary.TOTAL_KREDIT += tx.TABUNGAN_WAJIB + tx.TABUNGAN_REGULER;
    summary.TOTAL_POTONGAN += tx.POTONGAN;
    summary.TOTAL_PENARIKAN += tx.JUMLAH_PENARIKAN;
    summary.JUMLAH_TRANSAKSI += 1;
    if (!summary.TRANSAKSI_TERAKHIR || tx.TANGGAL_TRANSAKSI > summary.TRANSAKSI_TERAKHIR) {
      summary.TRANSAKSI_TERAKHIR = tx.TANGGAL_TRANSAKSI;
    }
  }

  summary.SALDO_AKHIR =
    summary.TOTAL_WAJIB + summary.TOTAL_REGULER - summary.TOTAL_POTONGAN - summary.TOTAL_PENARIKAN;
  return summary;
}

export function createBackupSnapshot(db: SitabDatabase, createdBy: string, notes: string): BackupMetaRecord {
  ensureDirectories();
  const now = nowJakartaIso();
  const stamp = now.slice(0, 19).replace(/[:T]/g, '-');
  const backupId = `BKP-${stamp}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const filename = `${backupId}.json`;
  const targetPath = path.resolve(BACKUP_DIR, filename);

  // Path traversal guard
  if (!targetPath.startsWith(BACKUP_DIR + path.sep)) {
    throw new Error('Invalid backup target path');
  }

  const payload = JSON.stringify(db, null, 2);
  fs.writeFileSync(targetPath, payload, 'utf8');

  const meta: BackupMetaRecord = {
    BACKUP_ID: backupId,
    FILENAME: filename,
    CREATED_AT: now,
    CREATED_BY: createdBy,
    SIZE_BYTES: Buffer.byteLength(payload, 'utf8'),
    TOTAL_STUDENTS: db.SISWA.length,
    TOTAL_TRANSACTIONS: db.TRANSAKSI.length,
    NOTES: notes || 'Backup manual database SITAB',
  };

  db.BACKUPS.unshift(meta);
  saveDatabase(db);
  return meta;
}

export function isSafeBackupFilename(filename: string): boolean {
  return /^BKP-[A-Za-z0-9_-]+\.json$/.test(filename);
}

export function readBackupFile(filename: string): string | null {
  const safeName = path.basename(filename);
  if (safeName !== filename || !isSafeBackupFilename(safeName)) return null;
  const fullPath = path.resolve(BACKUP_DIR, safeName);
  if (!fullPath.startsWith(BACKUP_DIR + path.sep)) return null;
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, 'utf8');
}

export function getAccessibleStudentIds(db: SitabDatabase, user: UserRecord): Set<string> | null {
  // null means all students (ADMIN & PETUGAS)
  if (user.ROLE === 'ADMIN' || user.ROLE === 'PETUGAS') {
    return null;
  }

  if (user.ROLE === 'GURU') {
    const assignedClassIds = new Set(
      db.KELAS.filter((k) => k.WALI_KELAS_ID === user.USER_ID && k.STATUS === 'AKTIF').map(
        (k) => k.KELAS_ID
      )
    );
    return new Set(
      db.SISWA.filter((s) => assignedClassIds.has(s.KELAS_ID)).map((s) => s.SISWA_ID)
    );
  }

  if (user.ROLE === 'ORANG_TUA') {
    const parent = db.ORANG_TUA.find((p) => p.USER_ID === user.USER_ID && p.STATUS === 'AKTIF');
    if (!parent) return new Set();
    const linkedIds = db.RELASI_ORANG_TUA.filter(
      (r) => r.ORANG_TUA_ID === parent.ORANG_TUA_ID && r.STATUS === 'AKTIF'
    ).map((r) => r.SISWA_ID);
    return new Set(linkedIds);
  }

  return new Set();
}

export function getAccessibleClassIds(db: SitabDatabase, user: UserRecord): Set<string> | null {
  if (user.ROLE === 'ADMIN' || user.ROLE === 'PETUGAS') {
    return null;
  }
  if (user.ROLE === 'GURU') {
    return new Set(
      db.KELAS.filter((k) => k.WALI_KELAS_ID === user.USER_ID && k.STATUS === 'AKTIF').map(
        (k) => k.KELAS_ID
      )
    );
  }
  if (user.ROLE === 'ORANG_TUA') {
    const allowedStudents = getAccessibleStudentIds(db, user);
    const classIds = new Set<string>();
    for (const s of db.SISWA) {
      if (allowedStudents && allowedStudents.has(s.SISWA_ID)) {
        classIds.add(s.KELAS_ID);
      }
    }
    return classIds;
  }
  return new Set();
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
}

export function sanitizeString(val: unknown, maxLen = 200): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function findStudentById(db: SitabDatabase, siswaId: string): StudentRecord | undefined {
  return db.SISWA.find((s) => s.SISWA_ID === siswaId);
}

export function findTransactionById(db: SitabDatabase, txId: string): TransactionRecord | undefined {
  return db.TRANSAKSI.find((t) => t.TRANSAKSI_ID === txId);
}
