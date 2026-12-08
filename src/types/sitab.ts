export type UserRole = 'ADMIN' | 'PETUGAS' | 'GURU' | 'ORANG_TUA';
export type RecordStatus = 'AKTIF' | 'NONAKTIF';
export type TransactionType = 'SETORAN' | 'PENARIKAN';
export type TransactionStatus = 'AKTIF' | 'BATAL';
export type WithdrawalStatus = 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
export type SessionPeriod = 'PAGI' | 'SIANG';

export interface PublicUser {
  USER_ID: string;
  USERNAME: string;
  NAMA_LENGKAP: string;
  ROLE: UserRole;
  STATUS: RecordStatus;
  EMAIL: string;
  TERAKHIR_LOGIN: string;
  CREATED_AT: string;
  UPDATED_AT: string;
  MUST_CHANGE_PASSWORD: boolean;
  ORANG_TUA_ID?: string;
  NO_HP?: string;
  LINKED_STUDENT_IDS?: string[];
  ASSIGNED_CLASS_IDS?: string[];
}

export interface SchoolInfo {
  namaSekolah: string;
  alamatSekolah: string;
  kepalaSekolah: string;
  tahunPelajaran: string;
  nominalWajibDefault: number;
  logoUrl?: string;
}

export interface ClassItem {
  KELAS_ID: string;
  NAMA_KELAS: string;
  TINGKAT: number;
  WALI_KELAS_ID: string;
  WALI_KELAS_NAMA?: string;
  STATUS: RecordStatus;
  JUMLAH_SISWA?: number;
  TOTAL_SALDO?: number;
}

export interface StudentItem {
  SISWA_ID: string;
  NIS: string;
  NISN: string;
  NAMA_SISWA: string;
  KELAS_ID: string;
  KELAS_NAMA: string;
  NAMA_AYAH: string;
  NAMA_IBU: string;
  NO_HP_ORANG_TUA: string;
  STATUS: RecordStatus;
  CREATED_AT: string;
  UPDATED_AT: string;
  TOTAL_WAJIB: number;
  TOTAL_REGULER: number;
  TOTAL_POTONGAN: number;
  TOTAL_PENARIKAN: number;
  SALDO_AKHIR: number;
  JUMLAH_TRANSAKSI: number;
  TRANSAKSI_TERAKHIR: string;
}

export interface TransactionItem {
  TRANSAKSI_ID: string;
  TIMESTAMP: string;
  TANGGAL_TRANSAKSI: string;
  SISWA_ID: string;
  NAMA_SISWA: string;
  KELAS_ID: string;
  KELAS_NAMA: string;
  JENIS_TRANSAKSI: TransactionType;
  TABUNGAN_WAJIB: number;
  TABUNGAN_REGULER: number;
  POTONGAN: number;
  JUMLAH_PENARIKAN: number;
  TOTAL_KREDIT: number;
  TOTAL_DEBIT: number;
  SALDO_DAMPAK: number;
  KETERANGAN: string;
  PENGIMPUT_ID: string;
  PENGIMPUT_LABEL: string;
  SESI: SessionPeriod;
  STATUS: TransactionStatus;
  REFERENSI_ID: string;
  CREATED_AT: string;
  UPDATED_AT: string;
}

export interface WithdrawalItem {
  PENGAJUAN_ID: string;
  TANGGAL_PENGAJUAN: string;
  SISWA_ID: string;
  NAMA_SISWA: string;
  KELAS_NAMA: string;
  ORANG_TUA_ID: string;
  JUMLAH_PENARIKAN: number;
  SALDO_SAAT_INI: number;
  ALASAN: string;
  STATUS: WithdrawalStatus;
  CATATAN_ADMIN: string;
  DIPROSES_OLEH: string;
  DIPROSES_OLEH_NAMA: string;
  TANGGAL_KEPUTUSAN: string;
  TRANSAKSI_ID: string;
}

export interface DashboardResponse {
  role: UserRole;
  stats: {
    totalSaldo: number;
    totalWajib: number;
    totalReguler: number;
    totalPotongan: number;
    totalPenarikan: number;
    jumlahSiswa: number;
    transaksiHariIni: number;
    setoranHariIni: number;
    pengajuanMenunggu: number;
    totalTransaksi: number;
  };
  charts: {
    monthlyTrend: Array<{
      bulan: string;
      wajib: number;
      reguler: number;
      potongan: number;
      penarikan: number;
      netto: number;
    }>;
    wajibVsReguler: Array<{ name: string; value: number }>;
    perClass: Array<{
      kelasId: string;
      kelasNama: string;
      saldo: number;
      wajib: number;
      reguler: number;
      siswaCount: number;
    }>;
    bySession: Array<{
      sesi: string;
      jumlahTransaksi: number;
      totalSaldo: number;
    }>;
  };
  recentTransactions: TransactionItem[];
  childSummaries: StudentItem[];
}

export interface SettingItem {
  SETTING_KEY: string;
  SETTING_VALUE: string;
  KETERANGAN: string;
}

export interface BackupMetaItem {
  BACKUP_ID: string;
  FILENAME: string;
  CREATED_AT: string;
  CREATED_BY: string;
  SIZE_BYTES: number;
  TOTAL_STUDENTS: number;
  TOTAL_TRANSACTIONS: number;
  NOTES: string;
}

export interface AuditLogItem {
  LOG_ID: string;
  TIMESTAMP: string;
  USER_ID: string;
  USERNAME: string;
  AKTIVITAS: string;
  MODUL: string;
  REFERENSI: string;
  KETERANGAN: string;
}

export interface MigrationIssueItem {
  ISSUE_ID: string;
  SOURCE_ROW: number;
  TIMESTAMP: string;
  TANGGAL_TRANSAKSI: string;
  KELAS_RAW: string;
  NAMA_RAW: string;
  TABUNGAN_WAJIB: number;
  TABUNGAN_REGULER: number;
  POTONGAN: number;
  KETERANGAN: string;
  PENGIMPUT: string;
  SESI: SessionPeriod;
  REASON: string;
  MESSAGE: string;
  RESOLVED: boolean;
}

export interface MigrationSummaryItem {
  LAST_IMPORTED_AT: string;
  SOURCE_FILE: string;
  TOTAL_SOURCE_ROWS: number;
  IMPORTED_ROWS: number;
  SKIPPED_ROWS: number;
  DUPLICATE_ROWS: number;
  MISSING_STUDENT_ROWS: number;
  SOURCE_WAJIB_TOTAL: number;
  SOURCE_REGULER_TOTAL: number;
  SOURCE_POTONGAN_TOTAL: number;
  IMPORTED_WAJIB_TOTAL: number;
  IMPORTED_REGULER_TOTAL: number;
  IMPORTED_POTONGAN_TOTAL: number;
  UNIQUE_STUDENTS_CREATED: number;
}

export type PageKey =
  | 'dashboard'
  | 'transaksi'
  | 'penarikan'
  | 'siswa'
  | 'laporan'
  | 'migrasi'
  | 'pengguna'
  | 'logo'
  | 'pengaturan';
