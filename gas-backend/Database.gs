/**
 * Database.gs: Setup otomatis seluruh sheet Google Spreadsheet & helper baca/tulis
 */

var SHEET_HEADERS = {
  USERS: [
    'USER_ID', 'USERNAME', 'PASSWORD_HASH', 'SALT', 'NAMA_LENGKAP', 'ROLE',
    'STATUS', 'EMAIL', 'TERAKHIR_LOGIN', 'CREATED_AT', 'UPDATED_AT', 'MUST_CHANGE_PASSWORD'
  ],
  SISWA: [
    'SISWA_ID', 'NIS', 'NISN', 'NAMA_SISWA', 'KELAS_ID', 'NAMA_AYAH',
    'NAMA_IBU', 'NO_HP_ORANG_TUA', 'STATUS', 'CREATED_AT', 'UPDATED_AT'
  ],
  KELAS: [
    'KELAS_ID', 'NAMA_KELAS', 'TINGKAT', 'WALI_KELAS_ID', 'STATUS'
  ],
  ORANG_TUA: [
    'ORANG_TUA_ID', 'USER_ID', 'NAMA_ORANG_TUA', 'NO_HP', 'EMAIL', 'STATUS', 'CREATED_AT'
  ],
  RELASI_ORANG_TUA: [
    'RELASI_ID', 'ORANG_TUA_ID', 'SISWA_ID', 'HUBUNGAN', 'STATUS'
  ],
  TRANSAKSI: [
    'TRANSAKSI_ID', 'TIMESTAMP', 'TANGGAL_TRANSAKSI', 'SISWA_ID', 'KELAS_ID',
    'JENIS_TRANSAKSI', 'TABUNGAN_WAJIB', 'TABUNGAN_REGULER', 'POTONGAN',
    'JUMLAH_PENARIKAN', 'TOTAL_KREDIT', 'TOTAL_DEBIT', 'SALDO_DAMPAK',
    'KETERANGAN', 'PENGIMPUT_ID', 'SESI', 'STATUS', 'REFERENSI_ID',
    'CREATED_AT', 'UPDATED_AT'
  ],
  PENGAJUAN_PENARIKAN: [
    'PENGAJUAN_ID', 'TANGGAL_PENGAJUAN', 'SISWA_ID', 'ORANG_TUA_ID',
    'JUMLAH_PENARIKAN', 'ALASAN', 'STATUS', 'CATATAN_ADMIN',
    'DIPROSES_OLEH', 'TANGGAL_KEPUTUSAN', 'TRANSAKSI_ID'
  ],
  PENGATURAN: [
    'SETTING_KEY', 'SETTING_VALUE', 'KETERANGAN'
  ],
  AUDIT_LOG: [
    'LOG_ID', 'TIMESTAMP', 'USER_ID', 'USERNAME', 'AKTIVITAS',
    'MODUL', 'REFERENSI', 'KETERANGAN'
  ]
};

function getSpreadsheet() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * Jalankan fungsi setupDatabase() satu kali dari menu Run di Apps Script Editor
 * untuk membuat seluruh sheet, header, 10 kelas awal, dan pengaturan standar.
 */
function setupDatabase() {
  var ss = getSpreadsheet();
  ss.setSpreadsheetTimeZone(SITAB_CONFIG.TIMEZONE);

  Object.keys(SHEET_HEADERS).forEach(function(sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    var headers = SHEET_HEADERS[sheetName];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#0B1F3A')
        .setFontColor('#FFFFFF');
    }
  });

  // Isi kelas awal 1A..6B jika masih kosong
  var kelasSheet = ss.getSheetByName(SITAB_CONFIG.SHEETS.KELAS);
  if (kelasSheet.getLastRow() === 1) {
    kelasSheet.getRange(2, 1, INITIAL_CLASSES.length, 5).setValues(INITIAL_CLASSES);
  }

  // Isi pengaturan awal jika masih kosong
  var settingSheet = ss.getSheetByName(SITAB_CONFIG.SHEETS.PENGATURAN);
  if (settingSheet.getLastRow() === 1) {
    var defaultSettings = [
      ['NAMA_SEKOLAH', 'MI MUSLIMAT NU', 'Nama resmi madrasah'],
      ['ALAMAT_SEKOLAH', 'Jl. Pendidikan Islam No. 1', 'Alamat resmi madrasah'],
      ['KEPALA_SEKOLAH', 'Kepala Madrasah MI Muslimat NU', 'Nama kepala sekolah'],
      ['TAHUN_PELAJARAN', '2026/2027', 'Tahun pelajaran aktif'],
      ['NOMINAL_WAJIB_DEFAULT', '2000', 'Nominal tabungan wajib standar (IDR)'],
      ['ZONA_WAKTU', 'Asia/Jakarta', 'Zona waktu sistem'],
      ['MATA_UANG', 'IDR', 'Mata uang resmi'],
      ['SESI_AKTIF', 'PAGI,SIANG', 'Sesi tabungan']
    ];
    settingSheet.getRange(2, 1, defaultSettings.length, 3).setValues(defaultSettings);
  }

  return { ok: true, message: 'setupDatabase() selesai dijalankan pada ' + ss.getName() };
}

function readSheetObjects(sheetName) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var obj = { _rowNumber: i + 1 };
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = values[i][j];
    }
    rows.push(obj);
  }
  return rows;
}

function appendSheetObject(sheetName, obj) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  var headers = SHEET_HEADERS[sheetName];
  var row = headers.map(function(h) {
    return obj[h] !== undefined ? obj[h] : '';
  });
  sheet.appendRow(row);
  return obj;
}

function updateSheetRowById(sheetName, idCol, idVal, updates) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var idIdx = headers.indexOf(idCol);
  if (idIdx < 0) return false;
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][idIdx]) === String(idVal)) {
      var updatedRow = headers.map(function(h, colIdx) {
        return updates[h] !== undefined ? updates[h] : values[i][colIdx];
      });
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([updatedRow]);
      return true;
    }
  }
  return false;
}
