/**
 * TransactionService.gs: Input transaksi dengan LockService, validasi rumus keuangan,
 * pencegahan duplikasi, dan pembatalan transaksi (tanpa menghapus riwayat).
 */

function createTransactionGas(actor, payload) {
  assertRole(actor, ['ADMIN', 'PETUGAS']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var tanggal = String(payload.TANGGAL_TRANSAKSI || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      throw new Error('400: Format tanggal harus YYYY-MM-DD.');
    }

    var students = readSheetObjects(SITAB_CONFIG.SHEETS.SISWA);
    var student = students.filter(function(s) {
      return s.SISWA_ID === payload.SISWA_ID && s.STATUS === 'AKTIF';
    })[0];
    if (!student) throw new Error('400: Siswa tidak terdaftar atau tidak aktif.');
    if (payload.KELAS_ID && student.KELAS_ID !== payload.KELAS_ID) {
      throw new Error('400: Kelas tidak sesuai dengan data siswa.');
    }

    var wajib = Math.max(0, Math.round(Number(payload.TABUNGAN_WAJIB) || 0));
    var reguler = Math.max(0, Math.round(Number(payload.TABUNGAN_REGULER) || 0));
    var potongan = Math.max(0, Math.round(Number(payload.POTONGAN) || 0));
    if (wajib === 0 && reguler === 0 && potongan === 0) {
      throw new Error('400: Nominal transaksi tidak boleh seluruhnya 0.');
    }

    var sesi = String(payload.SESI || 'PAGI').toUpperCase() === 'SIANG' ? 'SIANG' : 'PAGI';
    var existing = readSheetObjects(SITAB_CONFIG.SHEETS.TRANSAKSI);

    // Pencegahan transaksi ganda identik
    if (!payload.ALLOW_DUPLICATE) {
      var dup = existing.some(function(t) {
        return t.STATUS === 'AKTIF' &&
          t.SISWA_ID === student.SISWA_ID &&
          String(t.TANGGAL_TRANSAKSI).slice(0, 10) === tanggal &&
          Number(t.TABUNGAN_WAJIB) === wajib &&
          Number(t.TABUNGAN_REGULER) === reguler &&
          Number(t.POTONGAN) === potongan &&
          t.SESI === sesi;
      });
      if (dup) throw new Error('409: Transaksi identik sudah tercatat pada tanggal dan sesi ini.');
    }

    var totalKredit = wajib + reguler;
    var totalDebit = potongan;
    var saldoDampak = totalKredit - totalDebit;

    var balances = computeStudentBalancesGas();
    var currentSaldo = balances[student.SISWA_ID] ? balances[student.SISWA_ID].saldo : 0;
    if (currentSaldo + saldoDampak < 0) {
      throw new Error('400: Potongan melebihi saldo siswa yang tersedia.');
    }

    var now = sitabNowIso();
    var tx = {
      TRANSAKSI_ID: sitabGenerateId('TRX'),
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
      KETERANGAN: String(payload.KETERANGAN || '').trim(),
      PENGIMPUT_ID: actor.USER_ID,
      SESI: sesi,
      STATUS: 'AKTIF',
      REFERENSI_ID: '',
      CREATED_AT: now,
      UPDATED_AT: now
    };

    appendSheetObject(SITAB_CONFIG.SHEETS.TRANSAKSI, tx);
    writeAuditLog(
      actor.USER_ID,
      actor.USERNAME,
      'INPUT_TRANSAKSI',
      'TRANSAKSI',
      tx.TRANSAKSI_ID,
      'Setoran ' + student.NAMA_SISWA + ' Netto Rp' + saldoDampak
    );

    return {
      transaction: tx,
      saldoSetelah: currentSaldo + saldoDampak
    };
  } finally {
    lock.releaseLock();
  }
}

function cancelTransactionGas(actor, txId, alasan) {
  assertRole(actor, ['ADMIN']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var txs = readSheetObjects(SITAB_CONFIG.SHEETS.TRANSAKSI);
    var tx = txs.filter(function(t) { return t.TRANSAKSI_ID === txId; })[0];
    if (!tx) throw new Error('404: Transaksi tidak ditemukan.');
    if (tx.STATUS === 'BATAL') throw new Error('400: Transaksi sudah dibatalkan.');

    var balances = computeStudentBalancesGas();
    var currentSaldo = balances[tx.SISWA_ID] ? balances[tx.SISWA_ID].saldo : 0;
    var dampak = Number(tx.SALDO_DAMPAK) || 0;
    if (currentSaldo - dampak < 0) {
      throw new Error('400: Transaksi tidak dapat dibatalkan karena akan membuat saldo siswa menjadi negatif.');
    }

    var note = alasan || 'Dibatalkan Admin';
    updateSheetRowById(SITAB_CONFIG.SHEETS.TRANSAKSI, 'TRANSAKSI_ID', txId, {
      STATUS: 'BATAL',
      KETERANGAN: (tx.KETERANGAN ? tx.KETERANGAN + ' ' : '') + '[BATAL: ' + note + ']',
      UPDATED_AT: sitabNowIso()
    });
    writeAuditLog(actor.USER_ID, actor.USERNAME, 'BATALKAN_TRANSAKSI', 'TRANSAKSI', txId, note);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
