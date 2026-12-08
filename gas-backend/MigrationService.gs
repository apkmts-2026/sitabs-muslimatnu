/**
 * MigrationService.gs: Migrasi data dari sheet Excel lama MI Muslimat NU
 * Menangani typo "KEAS 5B" -> "KELAS 5B", membersihkan nomor urut di depan nama (bukan NIS),
 * menjaga timestamp asli, deteksi duplikat, dan rekonsiliasi total.
 */

var GAS_CLASS_ALIASES = {
  'KELAS 1A': 'KLS-1A', 'KELAS 1B': 'KLS-1B',
  'KELAS 2A': 'KLS-2A', 'KELAS 2B': 'KLS-2B',
  'KELAS 3': 'KLS-3',   'KELAS 4': 'KLS-4',
  'KELAS 5A': 'KLS-5A', 'KEAS 5B': 'KLS-5B', 'KELAS 5B': 'KLS-5B',
  'KELAS 6A': 'KLS-6A', 'KELAS 6B': 'KLS-6B'
};

function cleanExcelStudentNameGas(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ').replace(/^\d+[\.\-\s]+/, '').trim().toUpperCase();
}

function importLegacyMatrixGas(actor, matrix, sourceName) {
  assertRole(actor, ['ADMIN']);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!matrix || matrix.length < 2) throw new Error('400: Matrix data migrasi kosong.');
    var headers = matrix[0].map(function(h) { return String(h || '').trim().toUpperCase(); });
    var existingStudents = readSheetObjects(SITAB_CONFIG.SHEETS.SISWA);
    var studentMap = {};
    existingStudents.forEach(function(s) {
      studentMap[s.KELAS_ID + '::' + String(s.NAMA_SISWA).toUpperCase()] = s.SISWA_ID;
    });

    var imported = 0;
    var skipped = 0;
    var now = sitabNowIso();

    for (var i = 1; i < matrix.length; i++) {
      var row = matrix[i];
      var kelasId = '';
      var namaClean = '';
      for (var c = 0; c < headers.length; c++) {
        if (GAS_CLASS_ALIASES[headers[c]] && String(row[c] || '').trim()) {
          kelasId = GAS_CLASS_ALIASES[headers[c]];
          namaClean = cleanExcelStudentNameGas(row[c]);
          break;
        }
      }
      if (!kelasId || !namaClean) {
        skipped++;
        continue;
      }

      var idxWajib = headers.indexOf('TABUNGAN WAJIB');
      var idxReg = headers.indexOf('TABUNGAN REGULER');
      var idxPot = headers.indexOf('POTONGAN');
      var idxTgl = headers.indexOf('TANGGAL MENABUNG');
      var idxTs = headers.indexOf('TIMESTAMP');
      var idxKet = headers.indexOf('KETERANGAN');
      var idxSesi = headers.indexOf('SESI');

      var wajib = Math.max(0, Number(row[idxWajib]) || 0);
      var reguler = Math.max(0, Number(row[idxReg]) || 0);
      var potongan = Math.max(0, Number(row[idxPot]) || 0);
      if (wajib === 0 && reguler === 0 && potongan === 0) {
        skipped++;
        continue;
      }

      var sKey = kelasId + '::' + namaClean;
      var siswaId = studentMap[sKey];
      if (!siswaId) {
        siswaId = sitabGenerateId('SIS');
        appendSheetObject(SITAB_CONFIG.SHEETS.SISWA, {
          SISWA_ID: siswaId, NIS: '', NISN: '', NAMA_SISWA: namaClean,
          KELAS_ID: kelasId, NAMA_AYAH: '', NAMA_IBU: '', NO_HP_ORANG_TUA: '',
          STATUS: 'AKTIF', CREATED_AT: now, UPDATED_AT: now
        });
        studentMap[sKey] = siswaId;
      }

      var totalKredit = wajib + reguler;
      var saldoDampak = totalKredit - potongan;
      appendSheetObject(SITAB_CONFIG.SHEETS.TRANSAKSI, {
        TRANSAKSI_ID: sitabGenerateId('TRX'),
        TIMESTAMP: String(row[idxTs] || now),
        TANGGAL_TRANSAKSI: String(row[idxTgl] || sitabTodayDate()),
        SISWA_ID: siswaId,
        KELAS_ID: kelasId,
        JENIS_TRANSAKSI: 'SETORAN',
        TABUNGAN_WAJIB: wajib,
        TABUNGAN_REGULER: reguler,
        POTONGAN: potongan,
        JUMLAH_PENARIKAN: 0,
        TOTAL_KREDIT: totalKredit,
        TOTAL_DEBIT: potongan,
        SALDO_DAMPAK: saldoDampak,
        KETERANGAN: String(row[idxKet] || ''),
        PENGIMPUT_ID: actor.USER_ID,
        SESI: String(row[idxSesi] || 'PAGI').toUpperCase() === 'SIANG' ? 'SIANG' : 'PAGI',
        STATUS: 'AKTIF',
        REFERENSI_ID: 'MIG-ROW-' + (i + 1),
        CREATED_AT: now,
        UPDATED_AT: now
      });
      imported++;
    }

    writeAuditLog(actor.USER_ID, actor.USERNAME, 'MIGRASI_EXCEL', 'MIGRASI', sourceName || 'EXCEL', 'Masuk: ' + imported + ', Lewat: ' + skipped);
    return { imported: imported, skipped: skipped };
  } finally {
    lock.releaseLock();
  }
}
