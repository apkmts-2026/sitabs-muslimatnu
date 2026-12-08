/**
 * UserService.gs: Manajemen akun Admin, Petugas, Guru Wali Kelas, dan Orang Tua (multi-anak)
 */

function listUsersGas(actor) {
  assertRole(actor, ['ADMIN']);
  var users = readSheetObjects(SITAB_CONFIG.SHEETS.USERS);
  var parents = readSheetObjects(SITAB_CONFIG.SHEETS.ORANG_TUA);
  var rels = readSheetObjects(SITAB_CONFIG.SHEETS.RELASI_ORANG_TUA);
  return users.map(function(u) {
    var pub = sanitizeUserOutput(u);
    var p = parents.filter(function(x) { return x.USER_ID === u.USER_ID; })[0];
    pub.LINKED_STUDENT_IDS = p ? rels.filter(function(r) {
      return r.ORANG_TUA_ID === p.ORANG_TUA_ID && r.STATUS === 'AKTIF';
    }).map(function(r) { return r.SISWA_ID; }) : [];
    return pub;
  });
}

function createUserGas(actor, payload) {
  assertRole(actor, ['ADMIN']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var users = readSheetObjects(SITAB_CONFIG.SHEETS.USERS);
    var uname = String(payload.USERNAME || '').trim().toLowerCase();
    if (!uname || uname.length < 3) throw new Error('400: Username minimal 3 karakter.');
    if (users.some(function(u) { return String(u.USERNAME).toLowerCase() === uname; })) {
      throw new Error('409: Username sudah dipakai.');
    }
    var salt = generateSalt();
    var hash = hashPasswordGas(payload.PASSWORD, salt);
    var now = sitabNowIso();
    var userId = sitabGenerateId('USR');
    var role = String(payload.ROLE || '').toUpperCase();
    var newUser = {
      USER_ID: userId,
      USERNAME: uname,
      PASSWORD_HASH: hash,
      SALT: salt,
      NAMA_LENGKAP: payload.NAMA_LENGKAP || uname,
      ROLE: role,
      STATUS: 'AKTIF',
      EMAIL: payload.EMAIL || '',
      TERAKHIR_LOGIN: '',
      CREATED_AT: now,
      UPDATED_AT: now,
      MUST_CHANGE_PASSWORD: role === 'ORANG_TUA' ? true : Boolean(payload.MUST_CHANGE_PASSWORD)
    };
    appendSheetObject(SITAB_CONFIG.SHEETS.USERS, newUser);

    if (role === 'ORANG_TUA') {
      var parentId = sitabGenerateId('ORT');
      appendSheetObject(SITAB_CONFIG.SHEETS.ORANG_TUA, {
        ORANG_TUA_ID: parentId,
        USER_ID: userId,
        NAMA_ORANG_TUA: newUser.NAMA_LENGKAP,
        NO_HP: payload.NO_HP || '',
        EMAIL: newUser.EMAIL,
        STATUS: 'AKTIF',
        CREATED_AT: now
      });
      var kids = payload.LINKED_STUDENT_IDS || [];
      kids.forEach(function(sid) {
        appendSheetObject(SITAB_CONFIG.SHEETS.RELASI_ORANG_TUA, {
          RELASI_ID: sitabGenerateId('REL'),
          ORANG_TUA_ID: parentId,
          SISWA_ID: sid,
          HUBUNGAN: 'ORANG_TUA',
          STATUS: 'AKTIF'
        });
      });
    }

    writeAuditLog(actor.USER_ID, actor.USERNAME, 'TAMBAH_PENGGUNA', 'PENGGUNA', userId, 'Akun ' + uname + ' (' + role + ') dibuat');
    return sanitizeUserOutput(newUser);
  } finally {
    lock.releaseLock();
  }
}

function changePasswordGas(actor, currentPassword, newPassword) {
  if (!newPassword || newPassword.length < 6) throw new Error('400: Password baru minimal 6 karakter.');
  if (hashPasswordGas(currentPassword, actor.SALT) !== actor.PASSWORD_HASH) {
    throw new Error('400: Password lama tidak sesuai.');
  }
  var salt = generateSalt();
  var hash = hashPasswordGas(newPassword, salt);
  updateSheetRowById(SITAB_CONFIG.SHEETS.USERS, 'USER_ID', actor.USER_ID, {
    PASSWORD_HASH: hash,
    SALT: salt,
    MUST_CHANGE_PASSWORD: false,
    UPDATED_AT: sitabNowIso()
  });
  writeAuditLog(actor.USER_ID, actor.USERNAME, 'UBAH_PASSWORD', 'AUTH', actor.USER_ID, 'Pengguna mengubah password');
  return { ok: true };
}
