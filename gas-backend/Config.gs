/**
 * SITAB - Sistem Informasi Tabungan Siswa (MI Muslimat NU)
 * Config.gs: Konfigurasi utama Spreadsheet, Zona Waktu, dan Struktur Sheet
 */

var SITAB_CONFIG = {
  APP_NAME: 'SITAB - Sistem Informasi Tabungan Siswa',
  SCHOOL_NAME: 'MI MUSLIMAT NU',
  TIMEZONE: 'Asia/Jakarta',
  CURRENCY: 'IDR',
  SESSION_TTL_SECONDS: 43200, // 12 jam
  BACKUP_FOLDER_NAME: 'SITAB_BACKUP_MI_MUSLIMAT_NU',
  SHEETS: {
    USERS: 'USERS',
    SISWA: 'SISWA',
    KELAS: 'KELAS',
    ORANG_TUA: 'ORANG_TUA',
    RELASI_ORANG_TUA: 'RELASI_ORANG_TUA',
    TRANSAKSI: 'TRANSAKSI',
    PENGAJUAN_PENARIKAN: 'PENGAJUAN_PENARIKAN',
    PENGATURAN: 'PENGATURAN',
    AUDIT_LOG: 'AUDIT_LOG'
  }
};

var INITIAL_CLASSES = [
  ['KLS-1A', '1A', 1, '', 'AKTIF'],
  ['KLS-1B', '1B', 1, '', 'AKTIF'],
  ['KLS-2A', '2A', 2, '', 'AKTIF'],
  ['KLS-2B', '2B', 2, '', 'AKTIF'],
  ['KLS-3',  '3',  3, '', 'AKTIF'],
  ['KLS-4',  '4',  4, '', 'AKTIF'],
  ['KLS-5A', '5A', 5, '', 'AKTIF'],
  ['KLS-5B', '5B', 5, '', 'AKTIF'],
  ['KLS-6A', '6A', 6, '', 'AKTIF'],
  ['KLS-6B', '6B', 6, '', 'AKTIF']
];

function sitabNowIso() {
  return Utilities.formatDate(new Date(), SITAB_CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss'+07:00'");
}

function sitabTodayDate() {
  return Utilities.formatDate(new Date(), SITAB_CONFIG.TIMEZONE, 'yyyy-MM-dd');
}

function sitabGenerateId(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), SITAB_CONFIG.TIMEZONE, 'yyyyMMddHHmmss') + '-' + Math.floor(1000 + Math.random() * 9000);
}
