/**
 * WithdrawalService.gs: Alur pengajuan penarikan (MENUNGGU) dan persetujuan khusus ADMIN
 * dengan LockService untuk mencegah double approval & saldo minus.
 */

function requestWithdrawalGas(actor, payload) {
  assertRole(actor, ['ADMIN', 'PETUGAS', 'ORANG_TUA']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var allowed = getAccessibleStudentIdMapGas(actor);
    if (allowed && !allowed[payload.SISWA_ID]) {
      throw new Error('403: Anda tidak memiliki akses atas siswa ini.');
    }

    var jumlah = Math.max(0, Math.round(Number(payload.JUMLAH_PENARIKAN) || 0));
    if (jumlah <= 0) throw new Error('400: Jumlah penarikan harus lebih dari 0.');

    var balances = computeStudentBalancesGas();
    var currentSaldo = balances[payload.SISWA_ID] ? balances[payload.SISWA_ID].saldo : 0;
    if (jumlah > currentSaldo) {
      throw new Error('400: Jumlah penarikan melebihi saldo siswa saat ini.');
    }

    var req = {
      PENGAJUAN_ID: sitabGenerateId('PNR'),
      TANGGAL_PENGAJUAN: sitabNowIso(),
      SISWA_ID: payload.SISWA_ID,
      ORANG_TUA_ID: actor.USER_ID,
      JUMLAH_PENARIKAN: jumlah,
      ALASAN: String(payload.ALASAN || '').trim(),
      STATUS: 'MENUNGGU',
      CATATAN_ADMIN: '',
      DIPROSES_OLEH: '',
      TANGGAL_KEPUTUSAN: '',
      TRANSAKSI_ID: ''
    };
    appendSheetObject(SITAB_CONFIG.SHEETS.PENGAJUAN_PENARIKAN, req);
    writeAuditLog(actor.USER_ID, actor.USERNAME, 'AJUKAN_PENARIKAN', 'PENARIKAN', req.PENGAJUAN_ID, 'Pengajuan Rp' + jumlah);
    return req;
  } finally {
    lock.releaseLock();
  }
}

function decideWithdrawalGas(actor, pengajuanId, decision, catatanAdmin) {
  // Ketat: hanya ADMIN yang boleh menyetujui/menolak penarikan (PETUGAS ditolak 403)
  assertRole(actor, ['ADMIN']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var list = readSheetObjects(SITAB_CONFIG.SHEETS.PENGAJUAN_PENARIKAN);
    var item = list.filter(function(w) { return w.PENGAJUAN_ID === pengajuanId; })[0];
    if (!item) throw new Error('404: Pengajuan penarikan tidak ditemukan.');
    if (item.STATUS !== 'MENUNGGU') {
      throw new Error('409: Pengajuan sudah diproses sebelumnya (' + item.STATUS + ').');
    }

    var now = sitabNowIso();
    if (decision === 'DITOLAK') {
      updateSheetRowById(SITAB_CONFIG.SHEETS.PENGAJUAN_PENARIKAN, 'PENGAJUAN_ID', pengajuanId, {
        STATUS: 'DITOLAK',
        CATATAN_ADMIN: catatanAdmin || 'Ditolak Administrator',
        DIPROSES_OLEH: actor.USER_ID,
        TANGGAL_KEPUTUSAN: now
      });
      writeAuditLog(actor.USER_ID, actor.USERNAME, 'TOLAK_PENARIKAN', 'PENARIKAN', pengajuanId, catatanAdmin || 'Ditolak');
      return { ok: true, status: 'DITOLAK' };
    }

    if (decision !== 'DISETUJUI') {
      throw new Error('400: Keputusan harus DISETUJUI atau DITOLAK.');
    }

    var balances = computeStudentBalancesGas();
    var currentSaldo = balances[item.SISWA_ID] ? balances[item.SISWA_ID].saldo : 0;
    var jumlah = Number(item.JUMLAH_PENARIKAN) || 0;
    if (jumlah > currentSaldo) {
      throw new Error('400: Saldo siswa tidak mencukupi saat persetujuan diproses.');
    }

    var students = readSheetObjects(SITAB_CONFIG.SHEETS.SISWA);
    var student = students.filter(function(s) { return s.SISWA_ID === item.SISWA_ID; })[0];
    var txId = sitabGenerateId('TRX-PNR');
    var today = sitabTodayDate();

    appendSheetObject(SITAB_CONFIG.SHEETS.TRANSAKSI, {
      TRANSAKSI_ID: txId,
      TIMESTAMP: now,
      TANGGAL_TRANSAKSI: today,
      SISWA_ID: item.SISWA_ID,
      KELAS_ID: student ? student.KELAS_ID : '',
      JENIS_TRANSAKSI: 'PENARIKAN',
      TABUNGAN_WAJIB: 0,
      TABUNGAN_REGULER: 0,
      POTONGAN: 0,
      JUMLAH_PENARIKAN: jumlah,
      TOTAL_KREDIT: 0,
      TOTAL_DEBIT: jumlah,
      SALDO_DAMPAK: -jumlah,
      KETERANGAN: 'Penarikan disetujui: ' + item.ALASAN,
      PENGIMPUT_ID: actor.USER_ID,
      SESI: 'PAGI',
      STATUS: 'AKTIF',
      REFERENSI_ID: pengajuanId,
      CREATED_AT: now,
      UPDATED_AT: now
    });

    updateSheetRowById(SITAB_CONFIG.SHEETS.PENGAJUAN_PENARIKAN, 'PENGAJUAN_ID', pengajuanId, {
      STATUS: 'DISETUJUI',
      CATATAN_ADMIN: catatanAdmin || 'Disetujui Administrator',
      DIPROSES_OLEH: actor.USER_ID,
      TANGGAL_KEPUTUSAN: now,
      TRANSAKSI_ID: txId
    });

    writeAuditLog(actor.USER_ID, actor.USERNAME, 'SETUJUI_PENARIKAN', 'PENARIKAN', pengajuanId, 'Debit ' + txId + ' Rp' + jumlah);
    return { ok: true, status: 'DISETUJUI', transaksiId: txId };
  } finally {
    lock.releaseLock();
  }
}
