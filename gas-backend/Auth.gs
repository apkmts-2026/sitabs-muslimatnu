/**
 * Auth.gs: Hashing SHA-256 + Salt, Session Token berbasis CacheService, dan Pemeriksaan Role Backend
 */

function generateSalt() {
  return Utilities.getUuid().replace(/-/g, '');
}

function hashPasswordGas(password, salt) {
  // Iterated SHA-256 stretching dengan salt unik per pengguna
  var raw = salt + ':' + password + ':SITAB_MI_MUSLIMAT_NU';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  for (var i = 0; i < 100; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  }
  return bytes.map(function(b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function createGasSession(user) {
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  var cache = CacheService.getScriptCache();
  var payload = JSON.stringify({
    userId: user.USER_ID,
    username: user.USERNAME,
    role: user.ROLE
  });
  cache.put('SITAB_SES_' + token, payload, SITAB_CONFIG.SESSION_TTL_SECONDS);
  return token;
}

function verifyGasSession(token) {
  if (!token) throw new Error('401: Sesi tidak valid atau kosong.');
  var cache = CacheService.getScriptCache();
  var raw = cache.get('SITAB_SES_' + token);
  if (!raw) throw new Error('401: Sesi telah berakhir. Silakan login ulang.');
  var parsed = JSON.parse(raw);
  var users = readSheetObjects(SITAB_CONFIG.SHEETS.USERS);
  var user = users.filter(function(u) { return u.USER_ID === parsed.userId; })[0];
  if (!user || user.STATUS !== 'AKTIF') {
    cache.remove('SITAB_SES_' + token);
    throw new Error('401: Akun tidak aktif.');
  }
  return user;
}

function assertRole(user, allowedRoles) {
  if (allowedRoles.indexOf(user.ROLE) === -1) {
    throw new Error('403: Akses ditolak untuk peran ' + user.ROLE);
  }
}

function sanitizeUserOutput(u) {
  return {
    USER_ID: u.USER_ID,
    USERNAME: u.USERNAME,
    NAMA_LENGKAP: u.NAMA_LENGKAP,
    ROLE: u.ROLE,
    STATUS: u.STATUS,
    EMAIL: u.EMAIL,
    TERAKHIR_LOGIN: u.TERAKHIR_LOGIN,
    CREATED_AT: u.CREATED_AT,
    UPDATED_AT: u.UPDATED_AT,
    MUST_CHANGE_PASSWORD: String(u.MUST_CHANGE_PASSWORD).toUpperCase() === 'TRUE'
  };
}

function authLogin(username, password) {
  var users = readSheetObjects(SITAB_CONFIG.SHEETS.USERS);
  var target = String(username || '').trim().toLowerCase();
  var user = users.filter(function(u) {
    return String(u.USERNAME).trim().toLowerCase() === target;
  })[0];

  if (!user) throw new Error('401: Username atau password salah.');
  var expected = hashPasswordGas(password, user.SALT);
  if (expected !== user.PASSWORD_HASH) throw new Error('401: Username atau password salah.');
  if (user.STATUS !== 'AKTIF') throw new Error('403: Akun dinonaktifkan.');

  var now = sitabNowIso();
  updateSheetRowById(SITAB_CONFIG.SHEETS.USERS, 'USER_ID', user.USER_ID, { TERAKHIR_LOGIN: now });
  writeAuditLog(user.USER_ID, user.USERNAME, 'LOGIN', 'AUTH', user.USER_ID, 'Login berhasil (' + user.ROLE + ')');

  var token = createGasSession(user);
  return { token: token, user: sanitizeUserOutput(user) };
}

function bootstrapFirstAdmin(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var users = readSheetObjects(SITAB_CONFIG.SHEETS.USERS);
    var hasAdmin = users.some(function(u) { return u.ROLE === 'ADMIN' && u.STATUS === 'AKTIF'; });
    if (hasAdmin) throw new Error('409: Akun Admin sudah terdaftar.');
    var salt = generateSalt();
    var hash = hashPasswordGas(payload.password, salt);
    var now = sitabNowIso();
    var admin = {
      USER_ID: 'USR-ADMIN-001',
      USERNAME: String(payload.username || 'admin').toLowerCase(),
      PASSWORD_HASH: hash,
      SALT: salt,
      NAMA_LENGKAP: payload.namaLengkap || 'Administrator SITAB',
      ROLE: 'ADMIN',
      STATUS: 'AKTIF',
      EMAIL: payload.email || '',
      TERAKHIR_LOGIN: now,
      CREATED_AT: now,
      UPDATED_AT: now,
      MUST_CHANGE_PASSWORD: false
    };
    appendSheetObject(SITAB_CONFIG.SHEETS.USERS, admin);
    writeAuditLog(admin.USER_ID, admin.USERNAME, 'INISIALISASI_ADMIN', 'AUTH', admin.USER_ID, 'Admin pertama dibuat');
    return { token: createGasSession(admin), user: sanitizeUserOutput(admin) };
  } finally {
    lock.releaseLock();
  }
}
