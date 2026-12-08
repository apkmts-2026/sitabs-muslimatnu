# Panduan Instalasi SITAB ke Google Spreadsheet & Google Apps Script
*(Ditulis dalam bahasa sederhana untuk non-programmer)*

Ikuti 6 langkah berikut untuk menghubungkan SITAB dengan Google Spreadsheet dan Google Drive milik MI Muslimat NU:

## Langkah 1: Buat Google Spreadsheet Baru
1. Buka Google Drive Anda (`drive.google.com`).
2. Klik **Baru (+)** -> **Google Spreadsheet**.
3. Beri nama file: `DATABASE SITAB MI MUSLIMAT NU`.

## Langkah 2: Buka Google Apps Script
1. Di dalam Google Spreadsheet tersebut, klik menu **Ekstensi (Extensions)** di bagian atas.
2. Pilih **Apps Script**. Tab baru editor skrip akan terbuka.

## Langkah 3: Salin 12 File Backend SITAB
Di dalam menu **Pengaturan -> Integrasi Google Apps Script** pada aplikasi SITAB ini, Anda dapat menyalin seluruh 12 file `.gs`:
1. `Code.gs` (timpa isi bawaan `Code.gs`)
2. Klik tanda **(+)** di samping tulisan **Files** -> pilih **Script**, lalu buat file satu per satu dengan nama persis:
   - `Config`
   - `Database`
   - `Auth`
   - `AuditService`
   - `UserService`
   - `StudentService`
   - `TransactionService`
   - `WithdrawalService`
   - `ReportService`
   - `MigrationService`
   - `BackupService`
3. Tempel (paste) kode dari masing-masing file, lalu klik ikon **Simpan (Ctrl+S)**.

## Langkah 4: Jalankan `setupDatabase()` Satu Kali
1. Pilih file `Database.gs`.
2. Di bilah atas, pilih fungsi **`setupDatabase`** pada dropdown fungsi.
3. Klik tombol **Jalankan (Run)**.
4. Jika muncul permintaan izin akses Google: klik **Tinjau Izin** -> pilih akun Google sekolah -> klik **Lanjutan (Advanced)** -> **Buka ... (tidak aman)** -> **Izinkan (Allow)**.
5. Kembali ke tab Google Spreadsheet Anda — seluruh 9 sheet (`USERS`, `SISWA`, `KELAS`, `ORANG_TUA`, `RELASI_ORANG_TUA`, `TRANSAKSI`, `PENGAJUAN_PENARIKAN`, `PENGATURAN`, `AUDIT_LOG`) beserta 10 kelas awal (`1A` s/d `6B`) akan langsung terbentuk otomatis.

## Langkah 5: Deploy sebagai Web App
1. Di pojok kanan atas Apps Script, klik **Terapkan (Deploy)** -> **Deployment baru (New deployment)**.
2. Klik ikon roda gigi di samping "Pilih jenis" -> pilih **Aplikasi web (Web app)**.
3. Isi deskripsi: `SITAB MI Muslimat NU v1`.
4. **Jalankan sebagai (Execute as)**: pilih **Saya (Me)**.
5. **Yang memiliki akses (Who has access)**: pilih **Siapa saja (Anyone)**.
6. Klik **Terapkan (Deploy)** lalu salin **URL Aplikasi Web** yang muncul (berawalan `https://script.google.com/macros/s/.../exec`).

## Langkah 6: Jadwalkan Backup Otomatis Harian (Opsional)
1. Di menu sebelah kiri Apps Script, klik ikon jam **Pemicu (Triggers)**.
2. Klik **+ Tambahkan Pemicu**.
3. Pilih fungsi: `scheduledDailyBackup`, sumber acara: `Berdasarkan waktu`, jenis pemicu: `Timer harian`, waktu: `23:00 - 00:00 WIB`.
4. Klik **Simpan**. Database akan ter-backup otomatis ke folder `SITAB_BACKUP_MI_MUSLIMAT_NU` di Google Drive setiap malam.
