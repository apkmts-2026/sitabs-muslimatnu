import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  createAuthMiddleware,
  createSession,
  extractBearerToken,
  hashPassword,
  requireRole,
  revokeAllSessionsExcept,
  revokeSession,
  revokeUserSessions,
  revokeUserSessionsExcept,
  toPublicUser,
  validatePasswordStrength,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  analyzeMatrixRows,
  buildImportedEntities,
  parseCsvText,
} from './server/csvImporter.ts';
import {
  appendAuditLog,
  computeAllStudentBalances,
  computeSingleStudentBalance,
  createBackupSnapshot,
  findStudentById,
  findTransactionById,
  generateId,
  getAccessibleClassIds,
  getAccessibleStudentIds,
  getDb,
  getDefaultCsvPath,
  getWorkspaceDataDir,
  getWritableDataDir,
  isSafeBackupFilename,
  nowJakartaIso,
  readBackupFile,
  sanitizeString,
  saveDatabase,
  setupDatabase,
  todayJakartaDate,
  withDbLock,
} from './server/db.ts';
import {
  buildDailyRecapReport,
  buildIndividualStudentReport,
  buildMonthlyRecapReport,
  buildSortedDateReport,
  buildStudentMonthlyRecapReport,
} from './server/reports.ts';
import type {
  ParentRecord,
  ParentStudentRelation,
  SessionPeriod,
  SitabDatabase,
  StudentRecord,
  TransactionRecord,
  UserRecord,
  UserRole,
  WithdrawalRequestRecord,
} from './server/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const GAS_DIR = path.resolve(process.cwd(), 'gas-backend');

// Initialize persistent database & real MI Muslimat NU dataset on startup
setupDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// Security headers (no unsafe-inline scripts; frame-friendly for AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const requireAuth = createAuthMiddleware((id) => getDb().USERS.find((u) => u.USER_ID === id));
const requireAuthAllowPasswordChange = createAuthMiddleware(
  (id) => getDb().USERS.find((u) => u.USER_ID === id),
  { allowPendingPasswordChange: true }
);

// Express 4 async error wrapper so rejected promises always reach the JSON error handler
function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void> | void
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const MAX_MONETARY_AMOUNT = 100_000_000_000; // Rp 100 Miliar safety ceiling

function parseNonNegativeAmount(val: unknown): { ok: boolean; value: number; error?: string } {
  if (val === undefined || val === null || val === '') {
    return { ok: true, value: 0 };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { ok: false, value: 0, error: 'Nominal tidak valid.' };
    if (val < 0) return { ok: false, value: 0, error: 'Nominal tidak boleh bernilai negatif.' };
    if (val > MAX_MONETARY_AMOUNT) {
      return { ok: false, value: 0, error: 'Nominal melebihi batas maksimum transaksi.' };
    }
    return { ok: true, value: Math.round(val) };
  }
  const raw = String(val).trim();
  if (!raw) return { ok: true, value: 0 };
  if (raw.includes('-')) {
    return { ok: false, value: 0, error: 'Nominal tidak boleh bernilai negatif.' };
  }
  const cleaned = raw.replace(/^Rp\.?\s*/i, '').replace(/\s+/g, '');
  if (!/^\d+(?:[.,]\d{3})*(?:[.,]\d+)?$/.test(cleaned) && !/^\d+$/.test(cleaned)) {
    return { ok: false, value: 0, error: 'Nominal harus berupa angka yang valid.' };
  }
  const normalized = cleaned.replace(/[.,](?=\d{3}(?:[.,]|$))/g, '').replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, value: 0, error: 'Nominal tidak valid.' };
  }
  if (num > MAX_MONETARY_AMOUNT) {
    return { ok: false, value: 0, error: 'Nominal melebihi batas maksimum transaksi.' };
  }
  return { ok: true, value: Math.round(num) };
}

function isAllowedGasWebappUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

const EDITABLE_SETTING_KEYS = new Set([
  'NAMA_SEKOLAH',
  'ALAMAT_SEKOLAH',
  'KEPALA_SEKOLAH',
  'TAHUN_PELAJARAN',
  'NOMINAL_WAJIB_DEFAULT',
  'ZONA_WAKTU',
  'MATA_UANG',
  'SESI_AKTIF',
  'GAS_WEBAPP_URL',
]);

// Helper: get setting value
function getSetting(db: SitabDatabase, key: string, fallback = ''): string {
  return db.PENGATURAN.find((s) => s.SETTING_KEY === key)?.SETTING_VALUE ?? fallback;
}

// =========================================================================
// HEALTH & PUBLIC AUTH STATUS
// =========================================================================
app.get('/api/health', (_req, res) => {
  const db = getDb();
  res.json({
    status: 'ok',
    timezone: 'Asia/Jakarta',
    students: db.SISWA.length,
    transactions: db.TRANSAKSI.length,
  });
});

app.get('/api/auth/status', (_req, res) => {
  const db = getDb();
  const hasAdmin = db.USERS.some((u) => u.ROLE === 'ADMIN' && u.STATUS === 'AKTIF');
  res.json({
    initialized: hasAdmin,
    schoolName: getSetting(db, 'NAMA_SEKOLAH', 'MI MUSLIMAT NU'),
    schoolAddress: getSetting(db, 'ALAMAT_SEKOLAH', ''),
    academicYear: getSetting(db, 'TAHUN_PELAJARAN', '2026/2027'),
    logoUrl: getSetting(db, 'LOGO_LEMBAGA_URL', ''),
  });
});

// Serve uploaded institution logo safely (strictly raster PNG/JPEG/WEBP from writable data directory)
const LOGO_STORAGE_DIR = getWritableDataDir();
const ALLOWED_LOGO_TYPES: Array<{ mime: string; ext: string }> = [
  { mime: 'image/png', ext: 'png' },
  { mime: 'image/jpeg', ext: 'jpg' },
  { mime: 'image/webp', ext: 'webp' },
];

function findExistingLogoFile(): { filePath: string; mime: string } | null {
  const dirs = process.env.SITAB_DATA_DIR
    ? [LOGO_STORAGE_DIR]
    : [LOGO_STORAGE_DIR, getWorkspaceDataDir()];
  for (const dir of dirs) {
    for (const t of ALLOWED_LOGO_TYPES) {
      const candidate = path.resolve(dir, `school-logo.${t.ext}`);
      if (candidate.startsWith(dir + path.sep) && fs.existsSync(candidate)) {
        return { filePath: candidate, mime: t.mime };
      }
    }
  }
  return null;
}

function detectImageTypeByMagicBytes(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

app.get('/api/school-logo', (_req, res) => {
  const found = findExistingLogoFile();
  if (!found) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', found.mime);
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(found.filePath);
});

// One-time first-run Admin setup (only works when no active Admin account exists)
app.post('/api/auth/bootstrap-admin', asyncHandler(async (req, res) => {
  await withDbLock(() => {
    const db = getDb();
    const hasAdmin = db.USERS.some((u) => u.ROLE === 'ADMIN' && u.STATUS === 'AKTIF');
    if (hasAdmin) {
      res.status(409).json({
        error: 'Akun Administrator sudah diinisialisasi. Silakan login menggunakan akun yang terdaftar.',
      });
      return;
    }

    const username = sanitizeString(req.body?.username || 'admin', 40).toLowerCase();
    const namaLengkap = sanitizeString(
      req.body?.namaLengkap || 'Administrator SITAB MI Muslimat NU',
      100
    );
    const email = sanitizeString(req.body?.email || 'admin@mimuslimatnu.sch.id', 100);
    const password = String(req.body?.password || '');
    const createStaffAccounts = Boolean(req.body?.createStaffAccounts);
    const staffPassword = String(req.body?.staffPassword || '');

    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      res.status(400).json({ error: 'Username harus 3-40 karakter huruf kecil, angka, titik, atau garis bawah.' });
      return;
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    if (createStaffAccounts) {
      const spwErr = validatePasswordStrength(staffPassword);
      if (spwErr) {
        res.status(400).json({ error: `Password awal akun petugas/guru/orang tua tidak valid: ${spwErr}` });
        return;
      }
    }

    const now = nowJakartaIso();
    const { hash, salt } = hashPassword(password);
    const adminUser: UserRecord = {
      USER_ID: 'USR-ADMIN-001',
      USERNAME: username,
      PASSWORD_HASH: hash,
      SALT: salt,
      NAMA_LENGKAP: namaLengkap,
      ROLE: 'ADMIN',
      STATUS: 'AKTIF',
      EMAIL: email,
      TERAKHIR_LOGIN: now,
      CREATED_AT: now,
      UPDATED_AT: now,
      MUST_CHANGE_PASSWORD: false,
    };
    db.USERS.push(adminUser);

    const createdAccounts: Array<{ username: string; role: UserRole; nama: string }> = [
      { username: adminUser.USERNAME, role: 'ADMIN', nama: adminUser.NAMA_LENGKAP },
    ];

    if (createStaffAccounts) {
      // Create Petugas accounts matching real spreadsheet inputters (LIDYA, OKTA) + 1 Wali Kelas 1A + 1 Orang Tua linked to 2 students
      const staffHash1 = hashPassword(staffPassword);
      const petugasLidya: UserRecord = {
        USER_ID: 'USR-PTG-001',
        USERNAME: 'lidya',
        PASSWORD_HASH: staffHash1.hash,
        SALT: staffHash1.salt,
        NAMA_LENGKAP: 'Lidya (Petugas Tabungan)',
        ROLE: 'PETUGAS',
        STATUS: 'AKTIF',
        EMAIL: 'lidya@mimuslimatnu.sch.id',
        TERAKHIR_LOGIN: '',
        CREATED_AT: now,
        UPDATED_AT: now,
        MUST_CHANGE_PASSWORD: false,
      };
      db.USERS.push(petugasLidya);
      createdAccounts.push({ username: 'lidya', role: 'PETUGAS', nama: petugasLidya.NAMA_LENGKAP });

      const staffHash2 = hashPassword(staffPassword);
      const guru1A: UserRecord = {
        USER_ID: 'USR-GRU-001',
        USERNAME: 'wali1a',
        PASSWORD_HASH: staffHash2.hash,
        SALT: staffHash2.salt,
        NAMA_LENGKAP: 'Wali Kelas 1A',
        ROLE: 'GURU',
        STATUS: 'AKTIF',
        EMAIL: 'wali1a@mimuslimatnu.sch.id',
        TERAKHIR_LOGIN: '',
        CREATED_AT: now,
        UPDATED_AT: now,
        MUST_CHANGE_PASSWORD: false,
      };
      db.USERS.push(guru1A);
      const k1a = db.KELAS.find((k) => k.KELAS_ID === 'KLS-1A');
      if (k1a) k1a.WALI_KELAS_ID = guru1A.USER_ID;
      createdAccounts.push({ username: 'wali1a', role: 'GURU', nama: guru1A.NAMA_LENGKAP });

      const staffHash3 = hashPassword(staffPassword);
      const parentUser: UserRecord = {
        USER_ID: 'USR-ORT-001',
        USERNAME: 'orangtua1',
        PASSWORD_HASH: staffHash3.hash,
        SALT: staffHash3.salt,
        NAMA_LENGKAP: 'Wali Murid Contoh',
        ROLE: 'ORANG_TUA',
        STATUS: 'AKTIF',
        EMAIL: 'walimurid@mimuslimatnu.sch.id',
        TERAKHIR_LOGIN: '',
        CREATED_AT: now,
        UPDATED_AT: now,
        MUST_CHANGE_PASSWORD: true,
      };
      db.USERS.push(parentUser);
      const parentRec: ParentRecord = {
        ORANG_TUA_ID: 'ORT-001',
        USER_ID: parentUser.USER_ID,
        NAMA_ORANG_TUA: parentUser.NAMA_LENGKAP,
        NO_HP: '081200000001',
        EMAIL: parentUser.EMAIL,
        STATUS: 'AKTIF',
        CREATED_AT: now,
      };
      db.ORANG_TUA.push(parentRec);

      // Link first 2 active students so multi-child support works immediately
      const sampleChildren = db.SISWA.filter((s) => s.STATUS === 'AKTIF').slice(0, 2);
      sampleChildren.forEach((child, idx) => {
        db.RELASI_ORANG_TUA.push({
          RELASI_ID: `REL-INIT-00${idx + 1}`,
          ORANG_TUA_ID: parentRec.ORANG_TUA_ID,
          SISWA_ID: child.SISWA_ID,
          HUBUNGAN: 'ORANG_TUA',
          STATUS: 'AKTIF',
        });
      });
      createdAccounts.push({
        username: 'orangtua1',
        role: 'ORANG_TUA',
        nama: parentUser.NAMA_LENGKAP,
      });
    }

    appendAuditLog(db, {
      userId: adminUser.USER_ID,
      username: adminUser.USERNAME,
      aktivitas: 'INISIALISASI_ADMIN',
      modul: 'AUTH',
      referensi: adminUser.USER_ID,
      keterangan: `Akun Administrator pertama dibuat (${createdAccounts.length} akun aktif).`,
    });

    saveDatabase(db);
    const session = createSession(adminUser);
    res.json({
      token: session.token,
      user: toPublicUser(adminUser),
      createdAccounts,
    });
  });
}));

// =========================================================================
// AUTH ROUTES
// =========================================================================
app.post('/api/auth/login', async (req, res, next) => {
  try {
    const username = sanitizeString(req.body?.username, 60).toLowerCase();
    const password = String(req.body?.password || '');
    const ipKey = `${req.ip || 'unknown'}:${username}`;

    if (!checkLoginRateLimit(ipKey)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit sebelum mencoba lagi.',
      });
      return;
    }

    if (!username || !password) {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    await withDbLock(() => {
      const db = getDb();
      const user = db.USERS.find((u) => u.USERNAME.toLowerCase() === username);

      if (!user || !verifyPassword(password, user.SALT, user.PASSWORD_HASH)) {
        res.status(401).json({ error: 'Username atau password tidak sesuai.' });
        return;
      }

      if (user.STATUS !== 'AKTIF') {
        res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan. Hubungi Administrator.' });
        return;
      }

      clearLoginRateLimit(ipKey);
      user.TERAKHIR_LOGIN = nowJakartaIso();
      appendAuditLog(db, {
        userId: user.USER_ID,
        username: user.USERNAME,
        aktivitas: 'LOGIN',
        modul: 'AUTH',
        referensi: user.USER_ID,
        keterangan: `Login berhasil sebagai ${user.ROLE}.`,
      });
      saveDatabase(db);

      const session = createSession(user);
      res.json({
        token: session.token,
        user: toPublicUser(user),
      });
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', requireAuthAllowPasswordChange, (req: AuthenticatedRequest, res) => {
  const token = extractBearerToken(req);
  if (token) revokeSession(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuthAllowPasswordChange, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const user = req.authUser!;
  const assignedClasses =
    user.ROLE === 'GURU'
      ? db.KELAS.filter((k) => k.WALI_KELAS_ID === user.USER_ID && k.STATUS === 'AKTIF')
      : [];
  let linkedChildren: Array<StudentRecord & { KELAS_NAMA: string }> = [];
  if (user.ROLE === 'ORANG_TUA') {
    const parent = db.ORANG_TUA.find((p) => p.USER_ID === user.USER_ID);
    if (parent) {
      const ids = new Set(
        db.RELASI_ORANG_TUA.filter(
          (r) => r.ORANG_TUA_ID === parent.ORANG_TUA_ID && r.STATUS === 'AKTIF'
        ).map((r) => r.SISWA_ID)
      );
      const classMap = new Map(db.KELAS.map((k) => [k.KELAS_ID, k.NAMA_KELAS]));
      linkedChildren = db.SISWA.filter((s) => ids.has(s.SISWA_ID)).map((s) => ({
        ...s,
        KELAS_NAMA: classMap.get(s.KELAS_ID) || '-',
      }));
    }
  }
  res.json({
    user: toPublicUser(user),
    assignedClasses,
    linkedChildren,
    school: {
      namaSekolah: getSetting(db, 'NAMA_SEKOLAH', 'MI MUSLIMAT NU'),
      alamatSekolah: getSetting(db, 'ALAMAT_SEKOLAH', ''),
      kepalaSekolah: getSetting(db, 'KEPALA_SEKOLAH', ''),
      tahunPelajaran: getSetting(db, 'TAHUN_PELAJARAN', '2026/2027'),
      nominalWajibDefault: Number(getSetting(db, 'NOMINAL_WAJIB_DEFAULT', '2000')) || 2000,
      logoUrl: getSetting(db, 'LOGO_LEMBAGA_URL', ''),
    },
  });
});

app.post(
  '/api/auth/change-password',
  requireAuthAllowPasswordChange,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    if (currentPassword === newPassword) {
      res.status(400).json({ error: 'Password baru tidak boleh sama dengan password lama.' });
      return;
    }

    await withDbLock(() => {
      const db = getDb();
      const user = db.USERS.find((u) => u.USER_ID === req.authUser!.USER_ID);
      if (!user) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      if (!verifyPassword(currentPassword, user.SALT, user.PASSWORD_HASH)) {
        res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
        return;
      }

      const { hash, salt } = hashPassword(newPassword);
      user.PASSWORD_HASH = hash;
      user.SALT = salt;
      user.MUST_CHANGE_PASSWORD = false;
      user.UPDATED_AT = nowJakartaIso();

      // Revoke other active sessions of this user while keeping the current session active
      revokeUserSessionsExcept(user.USER_ID, req.authSession?.token);

      appendAuditLog(db, {
        userId: user.USER_ID,
        username: user.USERNAME,
        aktivitas: 'UBAH_PASSWORD',
        modul: 'AUTH',
        referensi: user.USER_ID,
        keterangan: 'Pengguna berhasil memperbarui password akun.',
      });
      saveDatabase(db);

      res.json({ ok: true, user: toPublicUser(user) });
    });
  })
);

// =========================================================================
// DASHBOARD (ROLE-SPECIFIC REAL DATABASE METRICS)
// =========================================================================
app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const user = req.authUser!;
  const allowedStudents = getAccessibleStudentIds(db, user);
  const allowedClasses = getAccessibleClassIds(db, user);
  const today = todayJakartaDate();

  const scopedStudents = db.SISWA.filter((s) =>
    allowedStudents ? allowedStudents.has(s.SISWA_ID) : true
  );
  const scopedTxs = db.TRANSAKSI.filter((t) => {
    if (t.STATUS !== 'AKTIF') return false;
    if (allowedStudents && !allowedStudents.has(t.SISWA_ID)) return false;
    return true;
  });
  const scopedWithdrawals = db.PENGAJUAN_PENARIKAN.filter((w) =>
    allowedStudents ? allowedStudents.has(w.SISWA_ID) : true
  );

  let totalWajib = 0;
  let totalReguler = 0;
  let totalPotongan = 0;
  let totalPenarikan = 0;
  let transaksiHariIni = 0;
  let setoranHariIni = 0;
  let pagiTotal = 0;
  let siangTotal = 0;
  let pagiCount = 0;
  let siangCount = 0;

  const monthlyMap = new Map<
    string,
    { bulan: string; wajib: number; reguler: number; potongan: number; penarikan: number; netto: number }
  >();
  const classTotalsMap = new Map<
    string,
    { kelasId: string; kelasNama: string; saldo: number; wajib: number; reguler: number; siswaCount: number }
  >();

  for (const k of db.KELAS) {
    if (allowedClasses && !allowedClasses.has(k.KELAS_ID)) continue;
    classTotalsMap.set(k.KELAS_ID, {
      kelasId: k.KELAS_ID,
      kelasNama: k.NAMA_KELAS,
      saldo: 0,
      wajib: 0,
      reguler: 0,
      siswaCount: scopedStudents.filter((s) => s.KELAS_ID === k.KELAS_ID && s.STATUS === 'AKTIF')
        .length,
    });
  }

  for (const tx of scopedTxs) {
    totalWajib += tx.TABUNGAN_WAJIB;
    totalReguler += tx.TABUNGAN_REGULER;
    totalPotongan += tx.POTONGAN;
    totalPenarikan += tx.JUMLAH_PENARIKAN;

    if (tx.TANGGAL_TRANSAKSI === today) {
      transaksiHariIni += 1;
      setoranHariIni += tx.SALDO_DAMPAK;
    }

    if (tx.SESI === 'SIANG') {
      siangCount += 1;
      siangTotal += tx.SALDO_DAMPAK;
    } else {
      pagiCount += 1;
      pagiTotal += tx.SALDO_DAMPAK;
    }

    const ym = tx.TANGGAL_TRANSAKSI.slice(0, 7);
    let mEntry = monthlyMap.get(ym);
    if (!mEntry) {
      mEntry = { bulan: ym, wajib: 0, reguler: 0, potongan: 0, penarikan: 0, netto: 0 };
      monthlyMap.set(ym, mEntry);
    }
    mEntry.wajib += tx.TABUNGAN_WAJIB;
    mEntry.reguler += tx.TABUNGAN_REGULER;
    mEntry.potongan += tx.POTONGAN;
    mEntry.penarikan += tx.JUMLAH_PENARIKAN;
    mEntry.netto += tx.SALDO_DAMPAK;

    const cEntry = classTotalsMap.get(tx.KELAS_ID);
    if (cEntry) {
      cEntry.wajib += tx.TABUNGAN_WAJIB;
      cEntry.reguler += tx.TABUNGAN_REGULER;
      cEntry.saldo += tx.SALDO_DAMPAK;
    }
  }

  const totalSaldo = totalWajib + totalReguler - totalPotongan - totalPenarikan;
  const pengajuanMenunggu = scopedWithdrawals.filter((w) => w.STATUS === 'MENUNGGU').length;

  const studentMap = new Map(db.SISWA.map((s) => [s.SISWA_ID, s]));
  const classMap = new Map(db.KELAS.map((k) => [k.KELAS_ID, k]));
  const userMap = new Map(db.USERS.map((u) => [u.USER_ID, u.NAMA_LENGKAP]));

  const recentTransactions = [...scopedTxs]
    .sort((a, b) =>
      b.TANGGAL_TRANSAKSI === a.TANGGAL_TRANSAKSI
        ? b.TRANSAKSI_ID.localeCompare(a.TRANSAKSI_ID)
        : b.TANGGAL_TRANSAKSI.localeCompare(a.TANGGAL_TRANSAKSI)
    )
    .slice(0, 12)
    .map((tx) => ({
      ...tx,
      NAMA_SISWA: studentMap.get(tx.SISWA_ID)?.NAMA_SISWA || '-',
      KELAS_NAMA: classMap.get(tx.KELAS_ID)?.NAMA_KELAS || '-',
      PENGIMPUT_LABEL: tx.PENGIMPUT_NAMA || userMap.get(tx.PENGIMPUT_ID) || tx.PENGIMPUT_ID,
    }));

  // For Orang Tua & Guru, also provide per-student summary cards
  const allBalances = computeAllStudentBalances(db);
  const childSummaries =
    user.ROLE === 'ORANG_TUA' || user.ROLE === 'GURU'
      ? scopedStudents
          .map((s) => {
            const bal = allBalances.get(s.SISWA_ID);
            return {
              ...s,
              KELAS_NAMA: classMap.get(s.KELAS_ID)?.NAMA_KELAS || '-',
              TOTAL_WAJIB: bal?.TOTAL_WAJIB || 0,
              TOTAL_REGULER: bal?.TOTAL_REGULER || 0,
              TOTAL_POTONGAN: bal?.TOTAL_POTONGAN || 0,
              TOTAL_PENARIKAN: bal?.TOTAL_PENARIKAN || 0,
              SALDO_AKHIR: bal?.SALDO_AKHIR || 0,
              JUMLAH_TRANSAKSI: bal?.JUMLAH_TRANSAKSI || 0,
              TRANSAKSI_TERAKHIR: bal?.TRANSAKSI_TERAKHIR || '',
            };
          })
          .sort((a, b) => b.SALDO_AKHIR - a.SALDO_AKHIR)
      : [];

  res.json({
    role: user.ROLE,
    stats: {
      totalSaldo,
      totalWajib,
      totalReguler,
      totalPotongan,
      totalPenarikan,
      jumlahSiswa: scopedStudents.filter((s) => s.STATUS === 'AKTIF').length,
      transaksiHariIni,
      setoranHariIni,
      pengajuanMenunggu,
      totalTransaksi: scopedTxs.length,
    },
    charts: {
      monthlyTrend: Array.from(monthlyMap.values()).sort((a, b) => a.bulan.localeCompare(b.bulan)),
      wajibVsReguler: [
        { name: 'Tabungan Wajib', value: totalWajib },
        { name: 'Tabungan Reguler', value: totalReguler },
      ],
      perClass: Array.from(classTotalsMap.values()),
      bySession: [
        { sesi: 'PAGI', jumlahTransaksi: pagiCount, totalSaldo: pagiTotal },
        { sesi: 'SIANG', jumlahTransaksi: siangCount, totalSaldo: siangTotal },
      ],
    },
    recentTransactions,
    childSummaries,
  });
});

// =========================================================================
// CLASSES MODULE
// =========================================================================
app.get('/api/classes', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const allowedClasses = getAccessibleClassIds(db, req.authUser!);
  const userMap = new Map(db.USERS.map((u) => [u.USER_ID, u.NAMA_LENGKAP]));
  const balances = computeAllStudentBalances(db);

  const classes = db.KELAS.filter((k) =>
    allowedClasses ? allowedClasses.has(k.KELAS_ID) : true
  ).map((k) => {
    const classStudents = db.SISWA.filter((s) => s.KELAS_ID === k.KELAS_ID && s.STATUS === 'AKTIF');
    const totalSaldo = classStudents.reduce(
      (sum, s) => sum + (balances.get(s.SISWA_ID)?.SALDO_AKHIR || 0),
      0
    );
    return {
      ...k,
      WALI_KELAS_NAMA: userMap.get(k.WALI_KELAS_ID) || '-',
      JUMLAH_SISWA: classStudents.length,
      TOTAL_SALDO: totalSaldo,
    };
  });

  res.json({ classes });
});

app.post(
  '/api/classes',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const namaKelas = sanitizeString(req.body?.NAMA_KELAS, 20).toUpperCase();
      const tingkat = Number(req.body?.TINGKAT) || 1;
      const waliKelasId = sanitizeString(req.body?.WALI_KELAS_ID, 60);

      const codePart = namaKelas.replace(/[^A-Z0-9]/g, '');
      if (!namaKelas || !codePart) {
        res.status(400).json({ error: 'Nama kelas wajib diisi dengan huruf atau angka.' });
        return;
      }
      const kelasId = `KLS-${codePart}`;
      if (
        db.KELAS.some(
          (k) => k.NAMA_KELAS.toUpperCase() === namaKelas || k.KELAS_ID === kelasId
        )
      ) {
        res.status(409).json({ error: `Kelas ${namaKelas} sudah terdaftar.` });
        return;
      }
      if (waliKelasId) {
        const guru = db.USERS.find((u) => u.USER_ID === waliKelasId && u.ROLE === 'GURU');
        if (!guru) {
          res.status(400).json({ error: 'Wali kelas harus berasal dari pengguna dengan peran GURU.' });
          return;
        }
      }

      const newClass = {
        KELAS_ID: kelasId,
        NAMA_KELAS: namaKelas,
        TINGKAT: Math.min(6, Math.max(1, Math.round(tingkat))),
        WALI_KELAS_ID: waliKelasId,
        STATUS: 'AKTIF' as const,
      };
      db.KELAS.push(newClass);
      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'TAMBAH_KELAS',
        modul: 'KELAS',
        referensi: newClass.KELAS_ID,
        keterangan: `Menambahkan kelas ${newClass.NAMA_KELAS}.`,
      });
      saveDatabase(db);
      res.status(201).json({ kelas: newClass });
    });
  })
);

app.put(
  '/api/classes/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const kelas = db.KELAS.find((k) => k.KELAS_ID === req.params.id);
      if (!kelas) {
        res.status(404).json({ error: 'Kelas tidak ditemukan.' });
        return;
      }

      if (req.body?.WALI_KELAS_ID !== undefined) {
        const waliId = sanitizeString(req.body.WALI_KELAS_ID, 60);
        if (waliId) {
          const guru = db.USERS.find((u) => u.USER_ID === waliId && u.ROLE === 'GURU');
          if (!guru) {
            res.status(400).json({ error: 'Wali kelas harus berasal dari pengguna dengan peran GURU.' });
            return;
          }
        }
        kelas.WALI_KELAS_ID = waliId;
      }
      if (req.body?.STATUS === 'AKTIF' || req.body?.STATUS === 'NONAKTIF') {
        kelas.STATUS = req.body.STATUS;
      }

      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'UBAH_KELAS',
        modul: 'KELAS',
        referensi: kelas.KELAS_ID,
        keterangan: `Memperbarui konfigurasi kelas ${kelas.NAMA_KELAS}.`,
      });
      saveDatabase(db);
      res.json({ kelas });
    });
  })
);

// =========================================================================
// STUDENTS MODULE
// =========================================================================
app.get('/api/students', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const allowedStudents = getAccessibleStudentIds(db, req.authUser!);
  const kelasId = sanitizeString(req.query.kelasId, 40);
  const status = sanitizeString(req.query.status, 20);
  const search = sanitizeString(req.query.search, 100).toLowerCase();

  const classMap = new Map(db.KELAS.map((k) => [k.KELAS_ID, k.NAMA_KELAS]));
  const balances = computeAllStudentBalances(db);

  const students = db.SISWA.filter((s) => {
    if (allowedStudents && !allowedStudents.has(s.SISWA_ID)) return false;
    if (kelasId && s.KELAS_ID !== kelasId) return false;
    if (status && s.STATUS !== status) return false;
    if (search) {
      const hay = `${s.NAMA_SISWA} ${s.NIS} ${s.NISN} ${s.SISWA_ID} ${classMap.get(s.KELAS_ID) || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  })
    .map((s) => {
      const bal = balances.get(s.SISWA_ID);
      return {
        ...s,
        KELAS_NAMA: classMap.get(s.KELAS_ID) || '-',
        TOTAL_WAJIB: bal?.TOTAL_WAJIB || 0,
        TOTAL_REGULER: bal?.TOTAL_REGULER || 0,
        TOTAL_POTONGAN: bal?.TOTAL_POTONGAN || 0,
        TOTAL_PENARIKAN: bal?.TOTAL_PENARIKAN || 0,
        SALDO_AKHIR: bal?.SALDO_AKHIR || 0,
        JUMLAH_TRANSAKSI: bal?.JUMLAH_TRANSAKSI || 0,
        TRANSAKSI_TERAKHIR: bal?.TRANSAKSI_TERAKHIR || '',
      };
    })
    .sort((a, b) =>
      a.KELAS_NAMA === b.KELAS_NAMA
        ? a.NAMA_SISWA.localeCompare(b.NAMA_SISWA)
        : a.KELAS_NAMA.localeCompare(b.KELAS_NAMA)
    );

  res.json({ students });
});

app.post(
  '/api/students',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
    const db = getDb();
    const nama = sanitizeString(req.body?.NAMA_SISWA, 120).toUpperCase();
    const kelasId = sanitizeString(req.body?.KELAS_ID, 40);
    if (!nama) {
      res.status(400).json({ error: 'Nama siswa wajib diisi.' });
      return;
    }
    if (!db.KELAS.some((k) => k.KELAS_ID === kelasId)) {
      res.status(400).json({ error: 'Kelas yang dipilih tidak valid.' });
      return;
    }

    const now = nowJakartaIso();
    const student: StudentRecord = {
      SISWA_ID: `SIS-${String(db.SISWA.length + 1).padStart(4, '0')}-${Math.floor(10 + Math.random() * 89)}`,
      NIS: sanitizeString(req.body?.NIS, 30),
      NISN: sanitizeString(req.body?.NISN, 30),
      NAMA_SISWA: nama,
      KELAS_ID: kelasId,
      NAMA_AYAH: sanitizeString(req.body?.NAMA_AYAH, 100),
      NAMA_IBU: sanitizeString(req.body?.NAMA_IBU, 100),
      NO_HP_ORANG_TUA: sanitizeString(req.body?.NO_HP_ORANG_TUA, 30),
      STATUS: 'AKTIF',
      CREATED_AT: now,
      UPDATED_AT: now,
    };
    db.SISWA.push(student);
    appendAuditLog(db, {
      userId: req.authUser!.USER_ID,
      username: req.authUser!.USERNAME,
      aktivitas: 'TAMBAH_SISWA',
      modul: 'SISWA',
      referensi: student.SISWA_ID,
      keterangan: `Menambahkan siswa ${student.NAMA_SISWA} pada kelas ${kelasId}.`,
    });
    saveDatabase(db);
    res.status(201).json({ student });
  });
  })
);

app.put(
  '/api/students/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
    const db = getDb();
    const student = findStudentById(db, req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }

    if (req.body?.NAMA_SISWA !== undefined) {
      const nama = sanitizeString(req.body.NAMA_SISWA, 120).toUpperCase();
      if (!nama) {
        res.status(400).json({ error: 'Nama siswa tidak boleh kosong.' });
        return;
      }
      student.NAMA_SISWA = nama;
    }
    if (req.body?.KELAS_ID !== undefined) {
      const nextKelas = sanitizeString(req.body.KELAS_ID, 40);
      if (!db.KELAS.some((k) => k.KELAS_ID === nextKelas)) {
        res.status(400).json({ error: 'Kelas tujuan tidak valid.' });
        return;
      }
      student.KELAS_ID = nextKelas;
    }
    if (req.body?.NIS !== undefined) student.NIS = sanitizeString(req.body.NIS, 30);
    if (req.body?.NISN !== undefined) student.NISN = sanitizeString(req.body.NISN, 30);
    if (req.body?.NAMA_AYAH !== undefined) student.NAMA_AYAH = sanitizeString(req.body.NAMA_AYAH, 100);
    if (req.body?.NAMA_IBU !== undefined) student.NAMA_IBU = sanitizeString(req.body.NAMA_IBU, 100);
    if (req.body?.NO_HP_ORANG_TUA !== undefined) {
      student.NO_HP_ORANG_TUA = sanitizeString(req.body.NO_HP_ORANG_TUA, 30);
    }
    if (req.body?.STATUS === 'AKTIF' || req.body?.STATUS === 'NONAKTIF') {
      student.STATUS = req.body.STATUS;
    }
    student.UPDATED_AT = nowJakartaIso();

    appendAuditLog(db, {
      userId: req.authUser!.USER_ID,
      username: req.authUser!.USERNAME,
      aktivitas: 'UBAH_SISWA',
      modul: 'SISWA',
      referensi: student.SISWA_ID,
      keterangan: `Memperbarui data siswa ${student.NAMA_SISWA} (Status: ${student.STATUS}, Kelas: ${student.KELAS_ID}).`,
    });
    saveDatabase(db);
    res.json({ student });
  });
  })
);

app.post(
  '/api/students/import',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
    const db = getDb();
    const rows = Array.isArray(req.body?.students) ? req.body.students : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada data siswa yang dikirim.' });
      return;
    }
    const classByName = new Map(db.KELAS.map((k) => [k.NAMA_KELAS.toUpperCase(), k.KELAS_ID]));
    const existingKeys = new Set(
      db.SISWA.map((s) => `${s.KELAS_ID}::${s.NAMA_SISWA.toUpperCase()}`)
    );

    const now = nowJakartaIso();
    let created = 0;
    let skipped = 0;

    for (const item of rows) {
      const nama = sanitizeString(item?.NAMA_SISWA, 120).toUpperCase();
      const rawKelas = sanitizeString(item?.KELAS || item?.KELAS_ID, 30)
        .toUpperCase()
        .replace(/^KELAS\s+/, '')
        .replace(/^KLS-/, '');
      const kelasId = classByName.get(rawKelas);
      if (!nama || !kelasId) {
        skipped++;
        continue;
      }
      const key = `${kelasId}::${nama}`;
      if (existingKeys.has(key)) {
        skipped++;
        continue;
      }
      existingKeys.add(key);
      created++;
      db.SISWA.push({
        SISWA_ID: `SIS-${String(db.SISWA.length + 1).padStart(4, '0')}`,
        NIS: sanitizeString(item?.NIS, 30),
        NISN: sanitizeString(item?.NISN, 30),
        NAMA_SISWA: nama,
        KELAS_ID: kelasId,
        NAMA_AYAH: sanitizeString(item?.NAMA_AYAH, 100),
        NAMA_IBU: sanitizeString(item?.NAMA_IBU, 100),
        NO_HP_ORANG_TUA: sanitizeString(item?.NO_HP_ORANG_TUA, 30),
        STATUS: 'AKTIF',
        CREATED_AT: now,
        UPDATED_AT: now,
      });
    }

    appendAuditLog(db, {
      userId: req.authUser!.USER_ID,
      username: req.authUser!.USERNAME,
      aktivitas: 'IMPORT_SISWA',
      modul: 'SISWA',
      referensi: `${created}_BARU`,
      keterangan: `Import Excel siswa: ${created} ditambahkan, ${skipped} dilewati.`,
    });
    saveDatabase(db);
    res.json({ created, skipped });
  });
  })
);

// =========================================================================
// USERS & PARENTS MODULE (ADMIN ONLY)
// =========================================================================
app.get('/api/users', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const db = getDb();
  const users = db.USERS.map((u) => {
    const pub = toPublicUser(u);
    const parent = db.ORANG_TUA.find((p) => p.USER_ID === u.USER_ID);
    const linkedStudentIds = parent
      ? db.RELASI_ORANG_TUA.filter(
          (r) => r.ORANG_TUA_ID === parent.ORANG_TUA_ID && r.STATUS === 'AKTIF'
        ).map((r) => r.SISWA_ID)
      : [];
    const assignedClassIds =
      u.ROLE === 'GURU'
        ? db.KELAS.filter((k) => k.WALI_KELAS_ID === u.USER_ID).map((k) => k.KELAS_ID)
        : [];
    return {
      ...pub,
      ORANG_TUA_ID: parent?.ORANG_TUA_ID || '',
      NO_HP: parent?.NO_HP || '',
      LINKED_STUDENT_IDS: linkedStudentIds,
      ASSIGNED_CLASS_IDS: assignedClassIds,
    };
  });
  res.json({ users });
});

app.post(
  '/api/users',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
    const db = getDb();
    const username = sanitizeString(req.body?.USERNAME, 40).toLowerCase();
    const password = String(req.body?.PASSWORD || '');
    const namaLengkap = sanitizeString(req.body?.NAMA_LENGKAP, 120);
    const role = String(req.body?.ROLE || '').toUpperCase() as UserRole;
    const email = sanitizeString(req.body?.EMAIL, 100);
    const noHp = sanitizeString(req.body?.NO_HP, 30);
    const linkedStudentIds: string[] = Array.isArray(req.body?.LINKED_STUDENT_IDS)
      ? req.body.LINKED_STUDENT_IDS.map((x: unknown) => sanitizeString(x, 40)).filter(Boolean)
      : [];
    const assignedClassId = sanitizeString(req.body?.ASSIGNED_CLASS_ID, 40);

    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      res.status(400).json({ error: 'Username harus 3-40 karakter huruf kecil, angka, titik, atau garis bawah.' });
      return;
    }
    if (db.USERS.some((u) => u.USERNAME.toLowerCase() === username)) {
      res.status(409).json({ error: `Username "${username}" sudah digunakan.` });
      return;
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    if (!namaLengkap) {
      res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
      return;
    }
    if (!['ADMIN', 'PETUGAS', 'GURU', 'ORANG_TUA'].includes(role)) {
      res.status(400).json({ error: 'Role tidak valid.' });
      return;
    }

    const now = nowJakartaIso();
    const { hash, salt } = hashPassword(password);
    const userId = generateId('USR');
    const mustChange =
      role === 'ORANG_TUA'
        ? req.body?.MUST_CHANGE_PASSWORD !== false
        : Boolean(req.body?.MUST_CHANGE_PASSWORD);

    const newUser: UserRecord = {
      USER_ID: userId,
      USERNAME: username,
      PASSWORD_HASH: hash,
      SALT: salt,
      NAMA_LENGKAP: namaLengkap,
      ROLE: role,
      STATUS: 'AKTIF',
      EMAIL: email,
      TERAKHIR_LOGIN: '',
      CREATED_AT: now,
      UPDATED_AT: now,
      MUST_CHANGE_PASSWORD: mustChange,
    };
    db.USERS.push(newUser);

    if (role === 'GURU' && assignedClassId) {
      const kelas = db.KELAS.find((k) => k.KELAS_ID === assignedClassId);
      if (kelas) kelas.WALI_KELAS_ID = userId;
    }

    if (role === 'ORANG_TUA') {
      const parentId = generateId('ORT');
      const parentRec: ParentRecord = {
        ORANG_TUA_ID: parentId,
        USER_ID: userId,
        NAMA_ORANG_TUA: namaLengkap,
        NO_HP: noHp,
        EMAIL: email,
        STATUS: 'AKTIF',
        CREATED_AT: now,
      };
      db.ORANG_TUA.push(parentRec);

      for (const sid of linkedStudentIds) {
        if (findStudentById(db, sid)) {
          const rel: ParentStudentRelation = {
            RELASI_ID: generateId('REL'),
            ORANG_TUA_ID: parentId,
            SISWA_ID: sid,
            HUBUNGAN: 'ORANG_TUA',
            STATUS: 'AKTIF',
          };
          db.RELASI_ORANG_TUA.push(rel);
        }
      }
    }

    appendAuditLog(db, {
      userId: req.authUser!.USER_ID,
      username: req.authUser!.USERNAME,
      aktivitas: 'TAMBAH_PENGGUNA',
      modul: 'PENGGUNA',
      referensi: userId,
      keterangan: `Membuat akun ${username} (${role})${role === 'ORANG_TUA' ? ` dengan ${linkedStudentIds.length} anak terhubung` : ''}.`,
    });
    saveDatabase(db);
    res.status(201).json({ user: toPublicUser(newUser) });
  });
  })
);

app.put(
  '/api/users/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
    const db = getDb();
    const user = db.USERS.find((u) => u.USER_ID === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    if (req.body?.NAMA_LENGKAP !== undefined) {
      user.NAMA_LENGKAP = sanitizeString(req.body.NAMA_LENGKAP, 120) || user.NAMA_LENGKAP;
    }
    if (req.body?.EMAIL !== undefined) user.EMAIL = sanitizeString(req.body.EMAIL, 100);
    if (req.body?.STATUS === 'AKTIF' || req.body?.STATUS === 'NONAKTIF') {
      if (user.USER_ID === req.authUser!.USER_ID && req.body.STATUS === 'NONAKTIF') {
        res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
        return;
      }
      user.STATUS = req.body.STATUS;
      if (user.STATUS === 'NONAKTIF') {
        revokeUserSessions(user.USER_ID);
      }
    }
    if (req.body?.RESET_PASSWORD) {
      const newPw = String(req.body.RESET_PASSWORD);
      const err = validatePasswordStrength(newPw);
      if (err) {
        res.status(400).json({ error: err });
        return;
      }
      const { hash, salt } = hashPassword(newPw);
      user.PASSWORD_HASH = hash;
      user.SALT = salt;
      user.MUST_CHANGE_PASSWORD = req.body?.MUST_CHANGE_PASSWORD !== false;
      revokeUserSessions(user.USER_ID);
    }

    if (user.ROLE === 'ORANG_TUA' && Array.isArray(req.body?.LINKED_STUDENT_IDS)) {
      let parent = db.ORANG_TUA.find((p) => p.USER_ID === user.USER_ID);
      if (!parent) {
        parent = {
          ORANG_TUA_ID: generateId('ORT'),
          USER_ID: user.USER_ID,
          NAMA_ORANG_TUA: user.NAMA_LENGKAP,
          NO_HP: sanitizeString(req.body?.NO_HP, 30),
          EMAIL: user.EMAIL,
          STATUS: 'AKTIF',
          CREATED_AT: nowJakartaIso(),
        };
        db.ORANG_TUA.push(parent);
      } else {
        parent.NAMA_ORANG_TUA = user.NAMA_LENGKAP;
        if (req.body?.NO_HP !== undefined) parent.NO_HP = sanitizeString(req.body.NO_HP, 30);
      }

      const nextSet = new Set<string>(
        req.body.LINKED_STUDENT_IDS.map((x: unknown) => sanitizeString(x, 40)).filter(Boolean)
      );
      // Mark old relations inactive, activate/create requested ones
      for (const rel of db.RELASI_ORANG_TUA) {
        if (rel.ORANG_TUA_ID === parent.ORANG_TUA_ID) {
          rel.STATUS = nextSet.has(rel.SISWA_ID) ? 'AKTIF' : 'NONAKTIF';
          nextSet.delete(rel.SISWA_ID);
        }
      }
      for (const sid of nextSet) {
        if (findStudentById(db, sid)) {
          db.RELASI_ORANG_TUA.push({
            RELASI_ID: generateId('REL'),
            ORANG_TUA_ID: parent.ORANG_TUA_ID,
            SISWA_ID: sid,
            HUBUNGAN: 'ORANG_TUA',
            STATUS: 'AKTIF',
          });
        }
      }
    }

    user.UPDATED_AT = nowJakartaIso();
    appendAuditLog(db, {
      userId: req.authUser!.USER_ID,
      username: req.authUser!.USERNAME,
      aktivitas: 'UBAH_PENGGUNA',
      modul: 'PENGGUNA',
      referensi: user.USER_ID,
      keterangan: `Memperbarui akun ${user.USERNAME} (Status: ${user.STATUS}).`,
    });
    saveDatabase(db);
    res.json({ user: toPublicUser(user) });
  });
  })
);

// =========================================================================
// TRANSACTIONS MODULE
// =========================================================================
app.get('/api/transactions', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const allowedStudents = getAccessibleStudentIds(db, req.authUser!);
  const kelasId = sanitizeString(req.query.kelasId, 40);
  const siswaId = sanitizeString(req.query.siswaId, 40);
  const dateFrom = sanitizeString(req.query.dateFrom, 20);
  const dateTo = sanitizeString(req.query.dateTo, 20);
  const sesi = sanitizeString(req.query.sesi, 20);
  const status = sanitizeString(req.query.status, 20);
  const search = sanitizeString(req.query.search, 100).toLowerCase();
  const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 100));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const studentMap = new Map(db.SISWA.map((s) => [s.SISWA_ID, s]));
  const classMap = new Map(db.KELAS.map((k) => [k.KELAS_ID, k]));
  const userMap = new Map(db.USERS.map((u) => [u.USER_ID, u.NAMA_LENGKAP]));

  const filtered = db.TRANSAKSI.filter((tx) => {
    if (allowedStudents && !allowedStudents.has(tx.SISWA_ID)) return false;
    if (kelasId && tx.KELAS_ID !== kelasId) return false;
    if (siswaId && tx.SISWA_ID !== siswaId) return false;
    if (dateFrom && tx.TANGGAL_TRANSAKSI < dateFrom) return false;
    if (dateTo && tx.TANGGAL_TRANSAKSI > dateTo) return false;
    if (sesi && tx.SESI !== sesi) return false;
    if (status && tx.STATUS !== status) return false;
    if (search) {
      const sName = studentMap.get(tx.SISWA_ID)?.NAMA_SISWA || '';
      const hay = `${tx.TRANSAKSI_ID} ${sName} ${tx.KETERANGAN} ${tx.PENGIMPUT_NAMA || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  }).sort((a, b) =>
    b.TANGGAL_TRANSAKSI === a.TANGGAL_TRANSAKSI
      ? b.TRANSAKSI_ID.localeCompare(a.TRANSAKSI_ID)
      : b.TANGGAL_TRANSAKSI.localeCompare(a.TANGGAL_TRANSAKSI)
  );

  const page = filtered.slice(offset, offset + limit).map((tx) => ({
    ...tx,
    NAMA_SISWA: studentMap.get(tx.SISWA_ID)?.NAMA_SISWA || '-',
    KELAS_NAMA: classMap.get(tx.KELAS_ID)?.NAMA_KELAS || '-',
    PENGIMPUT_LABEL: tx.PENGIMPUT_NAMA || userMap.get(tx.PENGIMPUT_ID) || tx.PENGIMPUT_ID,
  }));

  res.json({
    total: filtered.length,
    transactions: page,
  });
});

app.post(
  '/api/transactions',
  requireAuth,
  requireRole('ADMIN', 'PETUGAS'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const tanggal = sanitizeString(req.body?.TANGGAL_TRANSAKSI, 20);
      const siswaId = sanitizeString(req.body?.SISWA_ID, 40);
      const kelasId = sanitizeString(req.body?.KELAS_ID, 40);
      const wajibParsed = parseNonNegativeAmount(req.body?.TABUNGAN_WAJIB);
      const regulerParsed = parseNonNegativeAmount(req.body?.TABUNGAN_REGULER);
      const potonganParsed = parseNonNegativeAmount(req.body?.POTONGAN);
      const keterangan = sanitizeString(req.body?.KETERANGAN, 250);
      const sesiRaw = sanitizeString(req.body?.SESI, 10).toUpperCase();
      const sesi: SessionPeriod = sesiRaw === 'SIANG' ? 'SIANG' : 'PAGI';
      const allowDuplicateOverride = Boolean(req.body?.ALLOW_DUPLICATE);

      if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
        res.status(400).json({ error: 'Format tanggal transaksi tidak valid (harus YYYY-MM-DD).' });
        return;
      }

      if (!wajibParsed.ok) {
        res.status(400).json({ error: `Tabungan Wajib: ${wajibParsed.error}` });
        return;
      }
      if (!regulerParsed.ok) {
        res.status(400).json({ error: `Tabungan Reguler: ${regulerParsed.error}` });
        return;
      }
      if (!potonganParsed.ok) {
        res.status(400).json({ error: `Potongan: ${potonganParsed.error}` });
        return;
      }
      const wajib = wajibParsed.value;
      const reguler = regulerParsed.value;
      const potongan = potonganParsed.value;

      const student = findStudentById(db, siswaId);
      if (!student || student.STATUS !== 'AKTIF') {
        res.status(400).json({ error: 'Siswa tidak terdaftar atau berstatus nonaktif.' });
        return;
      }

      if (kelasId && student.KELAS_ID !== kelasId) {
        res.status(400).json({
          error: 'Kelas yang dipilih tidak sesuai dengan kelas siswa yang terdaftar.',
        });
        return;
      }

      if (wajib === 0 && reguler === 0 && potongan === 0) {
        res.status(400).json({
          error: 'Minimal salah satu nominal (Tabungan Wajib, Reguler, atau Potongan) harus lebih dari 0.',
        });
        return;
      }

      // Duplicate transaction protection within same day/student/amounts/session
      if (!allowDuplicateOverride) {
        const duplicate = db.TRANSAKSI.find(
          (t) =>
            t.STATUS === 'AKTIF' &&
            t.SISWA_ID === student.SISWA_ID &&
            t.TANGGAL_TRANSAKSI === tanggal &&
            t.TABUNGAN_WAJIB === wajib &&
            t.TABUNGAN_REGULER === reguler &&
            t.POTONGAN === potongan &&
            t.SESI === sesi &&
            t.JENIS_TRANSAKSI === 'SETORAN'
        );
        if (duplicate) {
          res.status(409).json({
            code: 'DUPLICATE_TRANSACTION',
            error: `Transaksi identik untuk ${student.NAMA_SISWA} pada tanggal ${tanggal} sesi ${sesi} sudah tercatat (${duplicate.TRANSAKSI_ID}).`,
          });
          return;
        }
      }

      // Strict backend financial formulas
      const totalKredit = wajib + reguler;
      const totalDebit = potongan;
      const saldoDampak = totalKredit - totalDebit;

      // If net impact is negative (potongan > kredit), check student has sufficient balance
      const currentBal = computeSingleStudentBalance(db, student.SISWA_ID);
      if (currentBal.SALDO_AKHIR + saldoDampak < 0) {
        res.status(400).json({
          error: `Potongan melebihi saldo siswa yang tersedia (Saldo saat ini: Rp ${currentBal.SALDO_AKHIR.toLocaleString('id-ID')}).`,
        });
        return;
      }

      const now = nowJakartaIso();
      const txId = `TRX-${tanggal.replace(/-/g, '')}-${String(db.TRANSAKSI.length + 1).padStart(5, '0')}`;
      const newTx: TransactionRecord = {
        TRANSAKSI_ID: txId,
        TIMESTAMP: now,
        TANGGAL_TRANSAKSI: tanggal,
        SISWA_ID: student.SISWA_ID,
        KELAS_ID: student.KELAS_ID,
        JENIS_TRANSAKSI: 'SETORAN',
        TABUNGAN_WAJIB: wajib,
        TABUNGAN_REGULER: reguler,
        POTONGAN: potongan,
        JUMLAH_PENARIKAN: 0,
        TOTAL_KREDIT: totalKredit,
        TOTAL_DEBIT: totalDebit,
        SALDO_DAMPAK: saldoDampak,
        KETERANGAN: keterangan,
        PENGIMPUT_ID: req.authUser!.USER_ID,
        PENGIMPUT_NAMA: req.authUser!.NAMA_LENGKAP,
        SESI: sesi,
        STATUS: 'AKTIF',
        REFERENSI_ID: '',
        CREATED_AT: now,
        UPDATED_AT: now,
      };

      db.TRANSAKSI.push(newTx);
      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'INPUT_TRANSAKSI',
        modul: 'TRANSAKSI',
        referensi: txId,
        keterangan: `Setoran ${student.NAMA_SISWA}: Wajib Rp${wajib}, Reguler Rp${reguler}, Potongan Rp${potongan}, Netto Rp${saldoDampak}.`,
      });
      saveDatabase(db);

      const updatedBalance = computeSingleStudentBalance(db, student.SISWA_ID);
      const kelasNama = db.KELAS.find((k) => k.KELAS_ID === student.KELAS_ID)?.NAMA_KELAS || '-';
      res.status(201).json({
        transaction: {
          ...newTx,
          NAMA_SISWA: student.NAMA_SISWA,
          KELAS_NAMA: kelasNama,
          PENGIMPUT_LABEL: req.authUser!.NAMA_LENGKAP,
        },
        saldoSetelah: updatedBalance.SALDO_AKHIR,
      });
    });
  })
);

app.post(
  '/api/transactions/:id/cancel',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const tx = findTransactionById(db, req.params.id);
      if (!tx) {
        res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
        return;
      }
      if (tx.STATUS === 'BATAL') {
        res.status(400).json({ error: 'Transaksi ini sudah dibatalkan sebelumnya.' });
        return;
      }
      const currentBal = computeSingleStudentBalance(db, tx.SISWA_ID);
      if (currentBal.SALDO_AKHIR - tx.SALDO_DAMPAK < 0) {
        res.status(400).json({
          error: `Transaksi tidak dapat dibatalkan karena akan membuat saldo siswa menjadi negatif (Saldo saat ini: Rp ${currentBal.SALDO_AKHIR.toLocaleString('id-ID')}).`,
        });
        return;
      }
      const alasan = sanitizeString(req.body?.alasan || 'Dibatalkan oleh Administrator', 200);
      tx.STATUS = 'BATAL';
      tx.KETERANGAN = tx.KETERANGAN ? `${tx.KETERANGAN} [BATAL: ${alasan}]` : `[BATAL: ${alasan}]`;
      tx.UPDATED_AT = nowJakartaIso();

      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'BATALKAN_TRANSAKSI',
        modul: 'TRANSAKSI',
        referensi: tx.TRANSAKSI_ID,
        keterangan: `Transaksi ${tx.TRANSAKSI_ID} dibatalkan (Alasan: ${alasan}). Riwayat tetap tersimpan.`,
      });
      saveDatabase(db);
      res.json({ transaction: tx });
    });
  })
);

// =========================================================================
// WITHDRAWALS MODULE (STRICT BACKEND APPROVAL & BALANCE LOCK)
// =========================================================================
app.get('/api/withdrawals', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const allowedStudents = getAccessibleStudentIds(db, req.authUser!);
  const studentMap = new Map(db.SISWA.map((s) => [s.SISWA_ID, s]));
  const classMap = new Map(db.KELAS.map((k) => [k.KELAS_ID, k]));
  const userMap = new Map(db.USERS.map((u) => [u.USER_ID, u.NAMA_LENGKAP]));
  const balances = computeAllStudentBalances(db);

  const withdrawals = db.PENGAJUAN_PENARIKAN.filter((w) =>
    allowedStudents ? allowedStudents.has(w.SISWA_ID) : true
  )
    .sort((a, b) => b.TANGGAL_PENGAJUAN.localeCompare(a.TANGGAL_PENGAJUAN))
    .map((w) => {
      const student = studentMap.get(w.SISWA_ID);
      return {
        ...w,
        NAMA_SISWA: student?.NAMA_SISWA || '-',
        KELAS_NAMA: student ? classMap.get(student.KELAS_ID)?.NAMA_KELAS || '-' : '-',
        SALDO_SAAT_INI: balances.get(w.SISWA_ID)?.SALDO_AKHIR || 0,
        DIPROSES_OLEH_NAMA: userMap.get(w.DIPROSES_OLEH) || '-',
      };
    });

  res.json({ withdrawals });
});

app.post(
  '/api/withdrawals',
  requireAuth,
  requireRole('ADMIN', 'PETUGAS', 'ORANG_TUA'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const user = req.authUser!;
      const siswaId = sanitizeString(req.body?.SISWA_ID, 40);
      const jumlahParsed = parseNonNegativeAmount(req.body?.JUMLAH_PENARIKAN);
      const alasan = sanitizeString(req.body?.ALASAN, 250);

      const allowedStudents = getAccessibleStudentIds(db, user);
      if (allowedStudents && !allowedStudents.has(siswaId)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses untuk mengajukan penarikan bagi siswa ini.' });
        return;
      }

      if (!jumlahParsed.ok) {
        res.status(400).json({ error: `Jumlah penarikan: ${jumlahParsed.error}` });
        return;
      }
      const jumlah = jumlahParsed.value;

      const student = findStudentById(db, siswaId);
      if (!student || student.STATUS !== 'AKTIF') {
        res.status(400).json({ error: 'Siswa tidak ditemukan atau tidak aktif.' });
        return;
      }
      if (jumlah <= 0) {
        res.status(400).json({ error: 'Jumlah penarikan harus lebih dari Rp 0.' });
        return;
      }
      if (!alasan) {
        res.status(400).json({ error: 'Alasan penarikan wajib diisi.' });
        return;
      }

      const bal = computeSingleStudentBalance(db, siswaId);
      const pendingTotal = db.PENGAJUAN_PENARIKAN.filter(
        (w) => w.SISWA_ID === siswaId && w.STATUS === 'MENUNGGU'
      ).reduce((sum, w) => sum + w.JUMLAH_PENARIKAN, 0);

      if (jumlah + pendingTotal > bal.SALDO_AKHIR) {
        const sisaBisaDiajukan = Math.max(0, bal.SALDO_AKHIR - pendingTotal);
        res.status(400).json({
          error:
            pendingTotal > 0
              ? `Jumlah penarikan ditambah pengajuan yang masih menunggu (Rp ${pendingTotal.toLocaleString('id-ID')}) melebihi saldo siswa (maksimal sisa dapat diajukan: Rp ${sisaBisaDiajukan.toLocaleString('id-ID')}).`
              : `Jumlah penarikan melebihi saldo siswa saat ini (Rp ${bal.SALDO_AKHIR.toLocaleString('id-ID')}).`,
        });
        return;
      }

      const parent = db.ORANG_TUA.find((p) => p.USER_ID === user.USER_ID);
      const reqRecord: WithdrawalRequestRecord = {
        PENGAJUAN_ID: generateId('PNR'),
        TANGGAL_PENGAJUAN: nowJakartaIso(),
        SISWA_ID: student.SISWA_ID,
        ORANG_TUA_ID: parent?.ORANG_TUA_ID || user.USER_ID,
        JUMLAH_PENARIKAN: jumlah,
        ALASAN: alasan,
        STATUS: 'MENUNGGU',
        CATATAN_ADMIN: '',
        DIPROSES_OLEH: '',
        TANGGAL_KEPUTUSAN: '',
        TRANSAKSI_ID: '',
      };

      db.PENGAJUAN_PENARIKAN.unshift(reqRecord);
      appendAuditLog(db, {
        userId: user.USER_ID,
        username: user.USERNAME,
        aktivitas: 'AJUKAN_PENARIKAN',
        modul: 'PENARIKAN',
        referensi: reqRecord.PENGAJUAN_ID,
        keterangan: `Pengajuan penarikan ${student.NAMA_SISWA} sebesar Rp${jumlah} (Status: MENUNGGU, saldo belum dikurangi).`,
      });
      saveDatabase(db);
      res.status(201).json({ withdrawal: reqRecord });
    });
  })
);

// ONLY ADMIN can approve or reject withdrawals (Petugas strictly blocked with 403)
app.post(
  '/api/withdrawals/:id/decision',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const withdrawal = db.PENGAJUAN_PENARIKAN.find((w) => w.PENGAJUAN_ID === req.params.id);
      if (!withdrawal) {
        res.status(404).json({ error: 'Pengajuan penarikan tidak ditemukan.' });
        return;
      }
      // Prevent double approval or re-processing
      if (withdrawal.STATUS !== 'MENUNGGU') {
        res.status(409).json({
          error: `Pengajuan ini sudah diproses sebelumnya dengan status ${withdrawal.STATUS}.`,
        });
        return;
      }

      const decision = String(req.body?.decision || '').toUpperCase();
      const catatanAdmin = sanitizeString(req.body?.CATATAN_ADMIN, 250);
      const now = nowJakartaIso();

      if (decision !== 'DISETUJUI' && decision !== 'DITOLAK') {
        res.status(400).json({ error: 'Keputusan harus DISETUJUI atau DITOLAK.' });
        return;
      }

      if (decision === 'DITOLAK') {
        withdrawal.STATUS = 'DITOLAK';
        withdrawal.CATATAN_ADMIN = catatanAdmin || 'Pengajuan ditolak oleh Administrator.';
        withdrawal.DIPROSES_OLEH = req.authUser!.USER_ID;
        withdrawal.TANGGAL_KEPUTUSAN = now;

        appendAuditLog(db, {
          userId: req.authUser!.USER_ID,
          username: req.authUser!.USERNAME,
          aktivitas: 'TOLAK_PENARIKAN',
          modul: 'PENARIKAN',
          referensi: withdrawal.PENGAJUAN_ID,
          keterangan: `Penarikan Rp${withdrawal.JUMLAH_PENARIKAN} ditolak. Saldo tidak berkurang. Catatan: ${withdrawal.CATATAN_ADMIN}`,
        });
        saveDatabase(db);
        res.json({ withdrawal });
        return;
      }

      // Decision === 'DISETUJUI': Re-verify live balance inside mutex lock
      const student = findStudentById(db, withdrawal.SISWA_ID);
      if (!student) {
        res.status(400).json({ error: 'Data siswa terkait tidak ditemukan.' });
        return;
      }

      const liveBalance = computeSingleStudentBalance(db, withdrawal.SISWA_ID);
      if (withdrawal.JUMLAH_PENARIKAN > liveBalance.SALDO_AKHIR) {
        res.status(400).json({
          error: `Persetujuan dibatalkan otomatis karena saldo siswa tidak mencukupi (Saldo tersedia: Rp ${liveBalance.SALDO_AKHIR.toLocaleString('id-ID')}).`,
        });
        return;
      }

      const today = todayJakartaDate();
      const jakartaHour = Number(now.slice(11, 13));
      const txId = `TRX-PNR-${today.replace(/-/g, '')}-${String(db.TRANSAKSI.length + 1).padStart(5, '0')}`;
      const debitTx: TransactionRecord = {
        TRANSAKSI_ID: txId,
        TIMESTAMP: now,
        TANGGAL_TRANSAKSI: today,
        SISWA_ID: student.SISWA_ID,
        KELAS_ID: student.KELAS_ID,
        JENIS_TRANSAKSI: 'PENARIKAN',
        TABUNGAN_WAJIB: 0,
        TABUNGAN_REGULER: 0,
        POTONGAN: 0,
        JUMLAH_PENARIKAN: withdrawal.JUMLAH_PENARIKAN,
        TOTAL_KREDIT: 0,
        TOTAL_DEBIT: withdrawal.JUMLAH_PENARIKAN,
        SALDO_DAMPAK: -withdrawal.JUMLAH_PENARIKAN,
        KETERANGAN: `Penarikan disetujui: ${withdrawal.ALASAN}${catatanAdmin ? ` (${catatanAdmin})` : ''}`,
        PENGIMPUT_ID: req.authUser!.USER_ID,
        PENGIMPUT_NAMA: req.authUser!.NAMA_LENGKAP,
        SESI: jakartaHour >= 12 ? 'SIANG' : 'PAGI',
        STATUS: 'AKTIF',
        REFERENSI_ID: withdrawal.PENGAJUAN_ID,
        CREATED_AT: now,
        UPDATED_AT: now,
      };

      db.TRANSAKSI.push(debitTx);
      withdrawal.STATUS = 'DISETUJUI';
      withdrawal.CATATAN_ADMIN = catatanAdmin || 'Disetujui oleh Administrator.';
      withdrawal.DIPROSES_OLEH = req.authUser!.USER_ID;
      withdrawal.TANGGAL_KEPUTUSAN = now;
      withdrawal.TRANSAKSI_ID = txId;

      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'SETUJUI_PENARIKAN',
        modul: 'PENARIKAN',
        referensi: withdrawal.PENGAJUAN_ID,
        keterangan: `Penarikan ${student.NAMA_SISWA} Rp${withdrawal.JUMLAH_PENARIKAN} disetujui -> Transaksi debit ${txId}.`,
      });
      saveDatabase(db);
      res.json({
        withdrawal,
        transaction: debitTx,
        saldoSetelah: liveBalance.SALDO_AKHIR - withdrawal.JUMLAH_PENARIKAN,
      });
    });
  })
);

// =========================================================================
// REPORTS MODULE (ALL 5 REPORTS)
// =========================================================================
app.get('/api/reports/:type', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const user = req.authUser!;
  const type = String(req.params.type || '');
  const filter = {
    dateFrom: sanitizeString(req.query.dateFrom, 20),
    dateTo: sanitizeString(req.query.dateTo, 20),
    month: sanitizeString(req.query.month, 10),
    kelasId: sanitizeString(req.query.kelasId, 40),
    siswaId: sanitizeString(req.query.siswaId, 40),
    sesi: sanitizeString(req.query.sesi, 10),
  };

  if (type === 'harian') {
    res.json(buildDailyRecapReport(db, user, filter));
    return;
  }
  if (type === 'urut') {
    res.json(buildSortedDateReport(db, user, filter));
    return;
  }
  if (type === 'bulanan') {
    res.json(buildMonthlyRecapReport(db, user, filter));
    return;
  }
  if (type === 'siswa-bulanan') {
    res.json(buildStudentMonthlyRecapReport(db, user, filter));
    return;
  }
  if (type === 'individu') {
    if (!filter.siswaId) {
      res.status(400).json({ error: 'Pilih siswa terlebih dahulu untuk melihat laporan individu.' });
      return;
    }
    const report = buildIndividualStudentReport(db, user, filter.siswaId, filter);
    if (!report) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan atau di luar hak akses Anda.' });
      return;
    }
    res.json(report);
    return;
  }

  res.status(400).json({ error: 'Jenis laporan tidak dikenali.' });
});

// =========================================================================
// EXCEL MIGRATION MODULE (ADMIN ONLY)
// =========================================================================
app.get('/api/migration/status', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const db = getDb();
  res.json({
    summary: db.MIGRATION_SUMMARY,
    issues: db.MIGRATION_ISSUES,
    hasDefaultSourceFile: fs.existsSync(getDefaultCsvPath()),
  });
});

app.post('/api/migration/preview', requireAuth, requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const useDefault = Boolean(req.body?.useDefaultFile);
  let matrix: string[][] = [];
  let sourceName = sanitizeString(req.body?.sourceName || 'File Excel Migrasi', 120);

  if (useDefault) {
    const csvPath = getDefaultCsvPath();
    if (!fs.existsSync(csvPath)) {
      res.status(404).json({ error: 'File sumber bawaan MI Muslimat NU tidak ditemukan.' });
      return;
    }
    const content = fs.readFileSync(csvPath, 'utf8');
    matrix = parseCsvText(content);
    sourceName = 'Salinan TRANSAKSI TABUNGAN MI MUSLIMAT NU.csv';
  } else if (Array.isArray(req.body?.matrix)) {
    matrix = req.body.matrix.map((row: unknown) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []
    );
  } else {
    res.status(400).json({ error: 'Data tabel migrasi tidak valid.' });
    return;
  }

  const preview = analyzeMatrixRows(matrix, sourceName, db.KELAS);
  res.json({
    sourceName: preview.sourceName,
    detectedHeaders: preview.detectedHeaders,
    mappedColumns: preview.mappedColumns,
    totalRows: preview.totalRows,
    validCount: preview.validRows.length,
    sampleValidRows: preview.validRows.slice(0, 25),
    issues: preview.issues,
    uniqueStudentsCount: preview.uniqueStudentsPreview.length,
    reconciliation: preview.reconciliation,
  });
});

app.post(
  '/api/migration/commit',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
    const db = getDb();
    const useDefault = Boolean(req.body?.useDefaultFile);
    let matrix: string[][] = [];
    let sourceName = sanitizeString(req.body?.sourceName || 'File Excel Migrasi', 120);

    if (useDefault) {
      const csvPath = getDefaultCsvPath();
      if (!fs.existsSync(csvPath)) {
        res.status(404).json({ error: 'File sumber bawaan MI Muslimat NU tidak ditemukan.' });
        return;
      }
      matrix = parseCsvText(fs.readFileSync(csvPath, 'utf8'));
      sourceName = 'Salinan TRANSAKSI TABUNGAN MI MUSLIMAT NU.csv';
    } else if (Array.isArray(req.body?.matrix)) {
      matrix = req.body.matrix.map((row: unknown) =>
        Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []
      );
    } else {
      res.status(400).json({ error: 'Data tabel migrasi tidak valid.' });
      return;
    }

    const preview = analyzeMatrixRows(matrix, sourceName, db.KELAS);
    const now = nowJakartaIso();
    const imported = buildImportedEntities(preview, db.SISWA, db.TRANSAKSI, now);

    db.SISWA.push(...imported.newStudents);
    db.TRANSAKSI.push(...imported.newTransactions);
    db.MIGRATION_ISSUES = preview.issues;
    db.MIGRATION_SUMMARY = imported.summary;

    appendAuditLog(db, {
      userId: req.authUser!.USER_ID,
      username: req.authUser!.USERNAME,
      aktivitas: 'MIGRASI_EXCEL',
      modul: 'MIGRASI',
      referensi: sourceName,
      keterangan: `Migrasi ${sourceName}: ${imported.newTransactions.length} transaksi masuk, ${imported.newStudents.length} siswa baru, ${preview.issues.length} baris ditandai verifikasi.`,
    });
    saveDatabase(db);

    res.json({
      summary: imported.summary,
      issuesCount: preview.issues.length,
    });
  });
  })
);

app.post(
  '/api/migration/issues/:id/resolve',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const issue = db.MIGRATION_ISSUES.find((i) => i.ISSUE_ID === req.params.id);
      if (!issue) {
        res.status(404).json({ error: 'Baris verifikasi tidak ditemukan.' });
        return;
      }
      const action = String(req.body?.action || 'DISMISS').toUpperCase();
      if (action === 'IMPORT') {
        const siswaId = sanitizeString(req.body?.siswaId, 40);
        const student = findStudentById(db, siswaId);
        if (!student) {
          res.status(400).json({ error: 'Pilih siswa tujuan yang valid untuk memverifikasi baris ini.' });
          return;
        }
        const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(issue.TANGGAL_TRANSAKSI)
          ? issue.TANGGAL_TRANSAKSI
          : todayJakartaDate();
        const now = nowJakartaIso();
        const totalKredit = issue.TABUNGAN_WAJIB + issue.TABUNGAN_REGULER;
        const totalDebit = issue.POTONGAN;
        const saldoDampak = totalKredit - totalDebit;
        const txId = `TRX-VER-${tanggal.replace(/-/g, '')}-${String(db.TRANSAKSI.length + 1).padStart(5, '0')}`;

        db.TRANSAKSI.push({
          TRANSAKSI_ID: txId,
          TIMESTAMP: issue.TIMESTAMP || now,
          TANGGAL_TRANSAKSI: tanggal,
          SISWA_ID: student.SISWA_ID,
          KELAS_ID: student.KELAS_ID,
          JENIS_TRANSAKSI: 'SETORAN',
          TABUNGAN_WAJIB: issue.TABUNGAN_WAJIB,
          TABUNGAN_REGULER: issue.TABUNGAN_REGULER,
          POTONGAN: issue.POTONGAN,
          JUMLAH_PENARIKAN: 0,
          TOTAL_KREDIT: totalKredit,
          TOTAL_DEBIT: totalDebit,
          SALDO_DAMPAK: saldoDampak,
          KETERANGAN: issue.KETERANGAN || `Hasil verifikasi migrasi baris #${issue.SOURCE_ROW}`,
          PENGIMPUT_ID: req.authUser!.USER_ID,
          PENGIMPUT_NAMA: issue.PENGIMPUT || req.authUser!.NAMA_LENGKAP,
          SESI: issue.SESI,
          STATUS: 'AKTIF',
          REFERENSI_ID: issue.ISSUE_ID,
          CREATED_AT: now,
          UPDATED_AT: now,
        });
        issue.RESOLVED = true;
        appendAuditLog(db, {
          userId: req.authUser!.USER_ID,
          username: req.authUser!.USERNAME,
          aktivitas: 'VERIFIKASI_BARIS_MIGRASI',
          modul: 'MIGRASI',
          referensi: txId,
          keterangan: `Baris migrasi #${issue.SOURCE_ROW} diverifikasi ke siswa ${student.NAMA_SISWA}.`,
        });
      } else {
        issue.RESOLVED = true;
        appendAuditLog(db, {
          userId: req.authUser!.USER_ID,
          username: req.authUser!.USERNAME,
          aktivitas: 'ABAIKAN_BARIS_MIGRASI',
          modul: 'MIGRASI',
          referensi: issue.ISSUE_ID,
          keterangan: `Baris migrasi #${issue.SOURCE_ROW} (${issue.REASON}) ditandai selesai/diabaikan.`,
        });
      }
      saveDatabase(db);
      res.json({ issue });
    });
  })
);

// =========================================================================
// SETTINGS, BACKUP & AUDIT LOG (ADMIN ONLY)
// =========================================================================
app.get('/api/settings', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const db = getDb();
  res.json({ settings: db.PENGATURAN });
});

app.put(
  '/api/settings',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const updates = Array.isArray(req.body?.settings) ? req.body.settings : [];
      for (const item of updates) {
        const key = sanitizeString(item?.SETTING_KEY, 60).toUpperCase();
        const value = sanitizeString(item?.SETTING_VALUE, 500);
        if (!key || !EDITABLE_SETTING_KEYS.has(key)) continue;
        if (key === 'GAS_WEBAPP_URL' && value && !isAllowedGasWebappUrl(value)) {
          res.status(400).json({
            error: 'URL Google Apps Script harus HTTPS resmi dari script.google.com.',
          });
          return;
        }
        if (key === 'NOMINAL_WAJIB_DEFAULT') {
          const parsedNominal = parseNonNegativeAmount(value);
          if (!parsedNominal.ok || parsedNominal.value <= 0) {
            res.status(400).json({
              error: 'Nominal tabungan wajib default harus berupa angka lebih dari 0.',
            });
            return;
          }
        }
        const existing = db.PENGATURAN.find((s) => s.SETTING_KEY === key);
        if (existing) {
          existing.SETTING_VALUE = value;
        } else {
          db.PENGATURAN.push({
            SETTING_KEY: key,
            SETTING_VALUE: value,
            KETERANGAN: sanitizeString(item?.KETERANGAN, 150),
          });
        }
      }

      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'UBAH_PENGATURAN',
        modul: 'PENGATURAN',
        referensi: 'PENGATURAN_SISTEM',
        keterangan: 'Memperbarui konfigurasi sekolah dan sistem SITAB.',
      });
      saveDatabase(db);
      res.json({ settings: db.PENGATURAN });
    });
  })
);

app.post(
  '/api/settings/logo',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const dataUrl = String(req.body?.dataUrl || '').trim();
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) {
      res.status(400).json({
        error: 'Format gambar tidak didukung. Gunakan file PNG, JPG/JPEG, atau WEBP.',
      });
      return;
    }

    const buffer = Buffer.from(match[2], 'base64');
    const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
    if (buffer.length === 0 || buffer.length > MAX_LOGO_BYTES) {
      res.status(400).json({ error: 'Ukuran logo maksimal 2 MB.' });
      return;
    }

    const detected = detectImageTypeByMagicBytes(buffer);
    if (!detected) {
      res.status(400).json({
        error: 'Isi file bukan gambar PNG, JPG, atau WEBP yang valid.',
      });
      return;
    }

    await withDbLock(() => {
      if (!fs.existsSync(LOGO_STORAGE_DIR)) {
        fs.mkdirSync(LOGO_STORAGE_DIR, { recursive: true });
      }
      // Remove any previous logo files of other extensions
      for (const t of ALLOWED_LOGO_TYPES) {
        const oldPath = path.resolve(LOGO_STORAGE_DIR, `school-logo.${t.ext}`);
        if (oldPath.startsWith(LOGO_STORAGE_DIR + path.sep) && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }

      const targetPath = path.resolve(LOGO_STORAGE_DIR, `school-logo.${detected.ext}`);
      if (!targetPath.startsWith(LOGO_STORAGE_DIR + path.sep)) {
        res.status(400).json({ error: 'Lokasi penyimpanan logo tidak valid.' });
        return;
      }
      fs.writeFileSync(targetPath, buffer);

      const db = getDb();
      const logoUrl = `/api/school-logo?v=${Date.now()}`;
      const existing = db.PENGATURAN.find((s) => s.SETTING_KEY === 'LOGO_LEMBAGA_URL');
      if (existing) {
        existing.SETTING_VALUE = logoUrl;
      } else {
        db.PENGATURAN.push({
          SETTING_KEY: 'LOGO_LEMBAGA_URL',
          SETTING_VALUE: logoUrl,
          KETERANGAN: 'URL logo resmi lembaga hasil unggahan Administrator',
        });
      }

      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'UPLOAD_LOGO_LEMBAGA',
        modul: 'PENGATURAN',
        referensi: `school-logo.${detected.ext}`,
        keterangan: `Administrator mengunggah logo lembaga baru (${detected.mime}, ${(buffer.length / 1024).toFixed(1)} KB).`,
      });
      saveDatabase(db);
      res.json({ logoUrl });
    });
  })
);

app.delete(
  '/api/settings/logo',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      for (const t of ALLOWED_LOGO_TYPES) {
        const oldPath = path.resolve(LOGO_STORAGE_DIR, `school-logo.${t.ext}`);
        if (oldPath.startsWith(LOGO_STORAGE_DIR + path.sep) && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }

      const db = getDb();
      const existing = db.PENGATURAN.find((s) => s.SETTING_KEY === 'LOGO_LEMBAGA_URL');
      if (existing) {
        existing.SETTING_VALUE = '';
      }
      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'HAPUS_LOGO_LEMBAGA',
        modul: 'PENGATURAN',
        referensi: 'LOGO_LEMBAGA_URL',
        keterangan: 'Logo lembaga dihapus dan dikembalikan ke logo default SITAB.',
      });
      saveDatabase(db);
      res.json({ ok: true, logoUrl: '' });
    });
  })
);

app.get('/api/backups', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const db = getDb();
  res.json({ backups: db.BACKUPS });
});

app.post(
  '/api/backups',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const notes = sanitizeString(req.body?.notes || 'Backup manual database SITAB', 200);
      const meta = createBackupSnapshot(db, req.authUser!.USERNAME, notes);
      appendAuditLog(db, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'BUAT_BACKUP',
        modul: 'BACKUP',
        referensi: meta.BACKUP_ID,
        keterangan: `Snapshot backup dibuat (${meta.TOTAL_STUDENTS} siswa, ${meta.TOTAL_TRANSACTIONS} transaksi).`,
      });
      saveDatabase(db);
      res.status(201).json({ backup: meta });
    });
  })
);

app.get('/api/backups/:filename/download', requireAuth, requireRole('ADMIN'), (req, res) => {
  const requested = String(req.params.filename || '');
  if (!isSafeBackupFilename(requested)) {
    res.status(400).json({ error: 'Nama file backup tidak valid.' });
    return;
  }
  const content = readBackupFile(requested);
  if (!content) {
    res.status(404).json({ error: 'File backup tidak ditemukan.' });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${requested}"`);
  res.send(content);
});

app.post(
  '/api/backups/restore',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await withDbLock(() => {
      const db = getDb();
      const filename = sanitizeString(req.body?.filename, 120);
      let rawJson = '';

      if (filename) {
        if (!isSafeBackupFilename(filename)) {
          res.status(400).json({ error: 'Nama file backup tidak valid.' });
          return;
        }
        const content = readBackupFile(filename);
        if (!content) {
          res.status(404).json({ error: 'File backup tidak ditemukan.' });
          return;
        }
        rawJson = content;
      } else if (req.body?.snapshot && typeof req.body.snapshot === 'object') {
        rawJson = JSON.stringify(req.body.snapshot);
      } else {
        res.status(400).json({ error: 'Pilih file backup atau unggah file JSON backup yang valid.' });
        return;
      }

      let parsed: SitabDatabase;
      try {
        parsed = JSON.parse(rawJson) as SitabDatabase;
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          !Array.isArray(parsed.SISWA) ||
          !Array.isArray(parsed.TRANSAKSI) ||
          !Array.isArray(parsed.KELAS) ||
          !Array.isArray(parsed.USERS) ||
          !Array.isArray(parsed.PENGATURAN)
        ) {
          throw new Error('Struktur backup tidak valid.');
        }
        parsed.ORANG_TUA = Array.isArray(parsed.ORANG_TUA) ? parsed.ORANG_TUA : [];
        parsed.RELASI_ORANG_TUA = Array.isArray(parsed.RELASI_ORANG_TUA) ? parsed.RELASI_ORANG_TUA : [];
        parsed.PENGAJUAN_PENARIKAN = Array.isArray(parsed.PENGAJUAN_PENARIKAN)
          ? parsed.PENGAJUAN_PENARIKAN
          : [];
        parsed.AUDIT_LOG = Array.isArray(parsed.AUDIT_LOG) ? parsed.AUDIT_LOG : [];
        parsed.MIGRATION_ISSUES = Array.isArray(parsed.MIGRATION_ISSUES)
          ? parsed.MIGRATION_ISSUES
          : [];
        parsed.MIGRATION_SUMMARY = parsed.MIGRATION_SUMMARY ?? null;
      } catch {
        res.status(400).json({ error: 'Format file backup JSON tidak valid atau tabel tidak lengkap.' });
        return;
      }

      // Create automatic safety backup before restore
      createBackupSnapshot(db, req.authUser!.USERNAME, 'Backup otomatis sebelum restore');

      // Preserve current admin user if restored snapshot doesn't contain it
      if (!parsed.USERS.some((u) => u.USER_ID === req.authUser!.USER_ID)) {
        parsed.USERS = [...parsed.USERS, req.authUser!];
      }
      parsed.BACKUPS = db.BACKUPS;

      appendAuditLog(parsed, {
        userId: req.authUser!.USER_ID,
        username: req.authUser!.USERNAME,
        aktivitas: 'RESTORE_BACKUP',
        modul: 'BACKUP',
        referensi: filename || 'UPLOAD_JSON',
        keterangan: `Database dipulihkan (${parsed.SISWA.length} siswa, ${parsed.TRANSAKSI.length} transaksi).`,
      });
      saveDatabase(parsed);
      revokeAllSessionsExcept(req.authSession?.token);
      res.json({
        ok: true,
        students: parsed.SISWA.length,
        transactions: parsed.TRANSAKSI.length,
      });
    });
  })
);

app.get('/api/audit-logs', requireAuth, requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const modul = sanitizeString(req.query.modul, 40).toUpperCase();
  const limit = Math.min(500, Math.max(20, Number(req.query.limit) || 150));
  const logs = db.AUDIT_LOG.filter((l) => (modul ? l.MODUL === modul : true)).slice(0, limit);
  res.json({ logs });
});

// Expose Google Apps Script source files for Admin deployment guide & copy
app.get('/api/gas-files', requireAuth, requireRole('ADMIN'), (_req, res) => {
  if (!fs.existsSync(GAS_DIR)) {
    res.json({ files: [] });
    return;
  }
  const names = fs
    .readdirSync(GAS_DIR)
    .filter((f) => f.endsWith('.gs') || f.endsWith('.md'))
    .sort();
  const files = names.map((name) => {
    const full = path.resolve(GAS_DIR, name);
    if (!full.startsWith(GAS_DIR + path.sep)) return null;
    return {
      name,
      content: fs.readFileSync(full, 'utf8'),
    };
  }).filter(Boolean);
  res.json({ files });
});

// API 404 & Global JSON Error Handler (ensures /api/* always responds with clean JSON)
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API SITAB tidak ditemukan.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('SITAB API Error:', err);
  if (res.headersSent) return;
  const message =
    err instanceof Error && err.message
      ? err.message
      : 'Terjadi kesalahan internal pada server SITAB.';
  res.status(500).json({ error: message });
});

// =========================================================================
// VITE DEV / STATIC PROD SERVER ON PORT 3000 (OR process.env.PORT)
// =========================================================================
async function startServer() {
  const hasDist = fs.existsSync(path.resolve('dist/index.html'));
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (hasDist && process.env.DISABLE_HMR !== 'true');

  if (isProd) {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SITAB Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SITAB server:', err);
  process.exit(1);
});
