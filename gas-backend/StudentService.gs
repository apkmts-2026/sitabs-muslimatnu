/**
 * StudentService.gs: Data siswa, filter sesuai role (Guru/Orang Tua), dan perhitungan saldo backend
 */

function getAccessibleStudentIdMapGas(user) {
  if (user.ROLE === 'ADMIN' || user.ROLE === 'PETUGAS') return null;
  var map = {};
  if (user.ROLE === 'GURU') {
    var classes = readSheetObjects(SITAB_CONFIG.SHEETS.KELAS).filter(function(k) {
      return k.WALI_KELAS_ID === user.USER_ID && k.STATUS === 'AKTIF';
    });
    var classIds = {};
    classes.forEach(function(k) { classIds[k.KELAS_ID] = true; });
    readSheetObjects(SITAB_CONFIG.SHEETS.SISWA).forEach(function(s) {
      if (classIds[s.KELAS_ID]) map[s.SISWA_ID] = true;
    });
    return map;
  }
  if (user.ROLE === 'ORANG_TUA') {
    var parent = readSheetObjects(SITAB_CONFIG.SHEETS.ORANG_TUA).filter(function(p) {
      return p.USER_ID === user.USER_ID && p.STATUS === 'AKTIF';
    })[0];
    if (!parent) return map;
    readSheetObjects(SITAB_CONFIG.SHEETS.RELASI_ORANG_TUA).forEach(function(r) {
      if (r.ORANG_TUA_ID === parent.ORANG_TUA_ID && r.STATUS === 'AKTIF') {
        map[r.SISWA_ID] = true;
      }
    });
    return map;
  }
  return map;
}

function computeStudentBalancesGas() {
  var txs = readSheetObjects(SITAB_CONFIG.SHEETS.TRANSAKSI);
  var bal = {};
  txs.forEach(function(tx) {
    if (tx.STATUS !== 'AKTIF') return;
    if (!bal[tx.SISWA_ID]) {
      bal[tx.SISWA_ID] = { wajib: 0, reguler: 0, potongan: 0, penarikan: 0, saldo: 0, count: 0 };
    }
    var w = Number(tx.TABUNGAN_WAJIB) || 0;
    var r = Number(tx.TABUNGAN_REGULER) || 0;
    var p = Number(tx.POTONGAN) || 0;
    var d = Number(tx.JUMLAH_PENARIKAN) || 0;
    bal[tx.SISWA_ID].wajib += w;
    bal[tx.SISWA_ID].reguler += r;
    bal[tx.SISWA_ID].potongan += p;
    bal[tx.SISWA_ID].penarikan += d;
    bal[tx.SISWA_ID].saldo = bal[tx.SISWA_ID].wajib + bal[tx.SISWA_ID].reguler - bal[tx.SISWA_ID].potongan - bal[tx.SISWA_ID].penarikan;
    bal[tx.SISWA_ID].count += 1;
  });
  return bal;
}

function listStudentsGas(user, kelasId) {
  var allowed = getAccessibleStudentIdMapGas(user);
  var students = readSheetObjects(SITAB_CONFIG.SHEETS.SISWA);
  var classes = readSheetObjects(SITAB_CONFIG.SHEETS.KELAS);
  var classNameMap = {};
  classes.forEach(function(k) { classNameMap[k.KELAS_ID] = k.NAMA_KELAS; });
  var balances = computeStudentBalancesGas();

  return students.filter(function(s) {
    if (allowed && !allowed[s.SISWA_ID]) return false;
    if (kelasId && s.KELAS_ID !== kelasId) return false;
    return true;
  }).map(function(s) {
    var b = balances[s.SISWA_ID] || { wajib: 0, reguler: 0, potongan: 0, penarikan: 0, saldo: 0, count: 0 };
    s.KELAS_NAMA = classNameMap[s.KELAS_ID] || '-';
    s.TOTAL_WAJIB = b.wajib;
    s.TOTAL_REGULER = b.reguler;
    s.TOTAL_POTONGAN = b.potongan;
    s.TOTAL_PENARIKAN = b.penarikan;
    s.SALDO_AKHIR = b.saldo;
    s.JUMLAH_TRANSAKSI = b.count;
    return s;
  });
}

function createStudentGas(actor, payload) {
  assertRole(actor, ['ADMIN']);
  var now = sitabNowIso();
  var student = {
    SISWA_ID: sitabGenerateId('SIS'),
    NIS: payload.NIS || '',
    NISN: payload.NISN || '',
    NAMA_SISWA: String(payload.NAMA_SISWA || '').trim().toUpperCase(),
    KELAS_ID: payload.KELAS_ID,
    NAMA_AYAH: payload.NAMA_AYAH || '',
    NAMA_IBU: payload.NAMA_IBU || '',
    NO_HP_ORANG_TUA: payload.NO_HP_ORANG_TUA || '',
    STATUS: 'AKTIF',
    CREATED_AT: now,
    UPDATED_AT: now
  };
  if (!student.NAMA_SISWA) throw new Error('400: Nama siswa wajib diisi.');
  appendSheetObject(SITAB_CONFIG.SHEETS.SISWA, student);
  writeAuditLog(actor.USER_ID, actor.USERNAME, 'TAMBAH_SISWA', 'SISWA', student.SISWA_ID, student.NAMA_SISWA);
  return student;
}
