export type UserRole = 'ADMIN' | 'PETUGAS' | 'GURU' | 'ORANG_TUA';
export type RecordStatus = 'AKTIF' | 'NONAKTIF';
export type TransactionType = 'SETORAN' | 'PENARIKAN';
export type TransactionStatus = 'AKTIF' | 'BATAL';
export type WithdrawalStatus = 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
export type SessionPeriod = 'PAGI' | 'SIANG';

export interface UserRecord {
  USER_ID: string;
  USERNAME: string;
  PASSWORD_HASH: string;
  SALT: string;
  NAMA_LENGKAP: string;
  ROLE: UserRole;
  STATUS: RecordStatus;
  EMAIL: string;
  TERAKHIR_LOGIN: string;
  CREATED_AT: string;
  UPDATED_AT: string;
  MUST_CHANGE_PASSWORD: boolean;
}

export type PublicUser = Omit<UserRecord, 'PASSWORD_HASH' | 'SALT'>;

export interface ClassRecord {
  KELAS_ID: string;
  NAMA_KELAS: string;
  TINGKAT: number;
  WALI_KELAS_ID: string;
  STATUS: RecordStatus;
}

export interface StudentRecord {
  SISWA_ID: string;
  NIS: string;
  NISN: string;
  NAMA_SISWA: string;
  KELAS_ID: string;
  NAMA_AYAH: string;
  NAMA_IBU: string;
  NO_HP_ORANG_TUA: string;
  STATUS: RecordStatus;
  CREATED_AT: string;
  UPDATED_AT: string;
}

export interface ParentRecord {
  ORANG_TUA_ID: string;
  USER_ID: string;
  NAMA_ORANG_TUA: string;
  NO_HP: string;
  EMAIL: string;
  STATUS: RecordStatus;
  CREATED_AT: string;
}

export interface ParentStudentRelation {
  RELASI_ID: string;
  ORANG_TUA_ID: string;
  SISWA_ID: string;
  HUBUNGAN: string;
  STATUS: RecordStatus;
}

export interface TransactionRecord {
  TRANSAKSI_ID: string;
  TIMESTAMP: string;
  TANGGAL_TRANSAKSI: string; // YYYY-MM-DD
  SISWA_ID: string;
  KELAS_ID: string;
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
  PENGIMPUT_NAMA?: string;
  SESI: SessionPeriod;
  STATUS: TransactionStatus;
  REFERENSI_ID: string;
  CREATED_AT: string;
  UPDATED_AT: string;
}

export interface WithdrawalRequestRecord {
  PENGAJUAN_ID: string;
  TANGGAL_PENGAJUAN: string;
  SISWA_ID: string;
  ORANG_TUA_ID: string;
  JUMLAH_PENARIKAN: number;
  ALASAN: string;
  STATUS: WithdrawalStatus;
  CATATAN_ADMIN: string;
  DIPROSES_OLEH: string;
  TANGGAL_KEPUTUSAN: string;
  TRANSAKSI_ID: string;
}

export interface SettingRecord {
  SETTING_KEY: string;
  SETTING_VALUE: string;
  KETERANGAN: string;
}

export interface AuditLogRecord {
  LOG_ID: string;
  TIMESTAMP: string;
  USER_ID: string;
  USERNAME: string;
  AKTIVITAS: string;
  MODUL: string;
  REFERENSI: string;
  KETERANGAN: string;
}

export interface MigrationIssueRecord {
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
  REASON: 'MISSING_STUDENT' | 'DUPLICATE' | 'ZERO_TRANSACTION' | 'INVALID_CLASS' | 'INVALID_DATE';
  MESSAGE: string;
  RESOLVED: boolean;
}

export interface MigrationSummary {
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

export interface BackupMetaRecord {
  BACKUP_ID: string;
  FILENAME: string;
  CREATED_AT: string;
  CREATED_BY: string;
  SIZE_BYTES: number;
  TOTAL_STUDENTS: number;
  TOTAL_TRANSACTIONS: number;
  NOTES: string;
}

export interface SitabDatabase {
  USERS: UserRecord[];
  KELAS: ClassRecord[];
  SISWA: StudentRecord[];
  ORANG_TUA: ParentRecord[];
  RELASI_ORANG_TUA: ParentStudentRelation[];
  TRANSAKSI: TransactionRecord[];
  PENGAJUAN_PENARIKAN: WithdrawalRequestRecord[];
  PENGATURAN: SettingRecord[];
  AUDIT_LOG: AuditLogRecord[];
  MIGRATION_ISSUES: MigrationIssueRecord[];
  MIGRATION_SUMMARY: MigrationSummary | null;
  BACKUPS: BackupMetaRecord[];
}
