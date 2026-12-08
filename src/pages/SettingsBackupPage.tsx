import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Code2,
  Copy,
  DatabaseBackup,
  Download,
  History,
  Image as ImageIcon,
  RotateCcw,
  Save,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import { SitabLogo } from '../components/SitabLogo';
import { apiRequest, downloadAuthenticatedFile } from '../services/api';
import type { AuditLogItem, BackupMetaItem, SchoolInfo, SettingItem } from '../types/sitab';
import { formatDateTimeId, formatNumber } from '../utils/format';

type SubTab = 'settings' | 'logo' | 'backup' | 'audit' | 'gas';

interface SettingsBackupPageProps {
  school: SchoolInfo;
  initialTab?: SubTab;
  onSettingsUpdated?: () => void;
}

export function SettingsBackupPage({
  school,
  initialTab = 'settings',
  onSettingsUpdated,
}: SettingsBackupPageProps) {
  const [subTab, setSubTab] = useState<SubTab>(initialTab);
  const [logoPreview, setLogoPreview] = useState<string>('');
  const [logoFileName, setLogoFileName] = useState<string>('');

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);
  const [settings, setSettings] = useState<SettingItem[]>([]);
  const [backups, setBackups] = useState<BackupMetaItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditModule, setAuditModule] = useState('');
  const [gasFiles, setGasFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [selectedGasFile, setSelectedGasFile] = useState('');
  const [copiedFile, setCopiedFile] = useState('');

  const [backupNotes, setBackupNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadSettings = useCallback(async () => {
    const res = await apiRequest<{ settings: SettingItem[] }>('/api/settings');
    setSettings(res.settings);
  }, []);

  const loadBackups = useCallback(async () => {
    const res = await apiRequest<{ backups: BackupMetaItem[] }>('/api/backups');
    setBackups(res.backups);
  }, []);

  const loadAudit = useCallback(async () => {
    const res = await apiRequest<{ logs: AuditLogItem[] }>('/api/audit-logs', {
      query: { modul: auditModule, limit: 200 },
    });
    setAuditLogs(res.logs);
  }, [auditModule]);

  const loadGasFiles = useCallback(async () => {
    const res = await apiRequest<{ files: Array<{ name: string; content: string }> }>('/api/gas-files');
    setGasFiles(res.files);
    if (res.files.length > 0 && !selectedGasFile) {
      setSelectedGasFile(res.files[0].name);
    }
  }, [selectedGasFile]);

  useEffect(() => {
    if (subTab === 'settings') loadSettings();
    if (subTab === 'backup') loadBackups();
    if (subTab === 'audit') loadAudit();
    if (subTab === 'gas') loadGasFiles();
  }, [subTab, loadSettings, loadBackups, loadAudit, loadGasFiles]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: { settings },
      });
      setNotice('Pengaturan sekolah dan sistem SITAB berhasil disimpan.');
      onSettingsUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectLogoFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Format file harus PNG, JPG/JPEG, atau WEBP.');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Ukuran file logo maksimal 2 MB.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoPreview(reader.result);
        setLogoFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadLogo = async () => {
    if (!logoPreview) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest<{ logoUrl: string }>('/api/settings/logo', {
        method: 'POST',
        body: { dataUrl: logoPreview },
      });
      setLogoPreview('');
      setLogoFileName('');
      setNotice('Logo lembaga berhasil diunggah dan diterapkan ke seluruh tampilan SITAB.');
      onSettingsUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah logo lembaga.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLogo = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/settings/logo', { method: 'DELETE' });
      setLogoPreview('');
      setLogoFileName('');
      setNotice('Logo lembaga telah dihapus dan dikembalikan ke logo default SITAB.');
      onSettingsUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus logo lembaga.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBackup = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ backup: BackupMetaItem }>('/api/backups', {
        method: 'POST',
        body: { notes: backupNotes.trim() || 'Backup manual database SITAB' },
      });
      setNotice(`Backup ${res.backup.BACKUP_ID} berhasil dibuat.`);
      setBackupNotes('');
      await loadBackups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat backup.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreFromHistory = async (filename: string) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ students: number; transactions: number }>(
        '/api/backups/restore',
        {
          method: 'POST',
          body: { filename },
        }
      );
      setNotice(
        `Database berhasil dipulihkan dari ${filename} (${formatNumber(res.students)} siswa, ${formatNumber(res.transactions)} transaksi).`
      );
      await loadBackups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulihkan backup.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadRestoreJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const text = await file.text();
      const snapshot = JSON.parse(text);
      const res = await apiRequest<{ students: number; transactions: number }>(
        '/api/backups/restore',
        {
          method: 'POST',
          body: { snapshot },
        }
      );
      setNotice(
        `Database dipulihkan dari file ${file.name} (${formatNumber(res.students)} siswa, ${formatNumber(res.transactions)} transaksi).`
      );
      await loadBackups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Format JSON backup tidak valid.');
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  const handleCopyCode = async (name: string, content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedFile(name);
    setTimeout(() => setCopiedFile(''), 2000);
  };

  const activeGas = gasFiles.find((f) => f.name === selectedGasFile) || gasFiles[0];

  return (
    <div className="space-y-5">
      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'settings' as SubTab, label: 'Pengaturan Sekolah', icon: Settings },
          { key: 'logo' as SubTab, label: 'Logo Lembaga', icon: ImageIcon },
          { key: 'backup' as SubTab, label: 'Backup & Restore', icon: DatabaseBackup },
          { key: 'audit' as SubTab, label: 'Audit Log Sistem', icon: History },
          { key: 'gas' as SubTab, label: 'Google Apps Script (12 File .gs)', icon: Code2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                subTab === t.key
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. Settings */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Identitas Madrasah & Parameter SITAB</h2>
              <p className="text-xs text-slate-500">
                Nilai pengaturan digunakan pada kop laporan PDF, bukti transaksi, serta nominal default setoran.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('logo')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Upload Logo Lembaga
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {settings
              .filter((item) => item.SETTING_KEY !== 'LOGO_LEMBAGA_URL')
              .map((item) => {
                const realIdx = settings.findIndex((s) => s.SETTING_KEY === item.SETTING_KEY);
                return (
                  <div key={item.SETTING_KEY}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {item.SETTING_KEY.replace(/_/g, ' ')}
                    </label>
                    <input
                      type="text"
                      value={item.SETTING_VALUE}
                      onChange={(e) => {
                        const next = [...settings];
                        next[realIdx] = { ...item, SETTING_VALUE: e.target.value };
                        setSettings(next);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.KETERANGAN}</div>
                  </div>
                );
              })}
          </div>
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      )}

      {/* 1B. Upload Logo Lembaga */}
      {subTab === 'logo' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">Upload Logo Lembaga</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Logo yang diunggah akan tampil otomatis di halaman login, sidebar aplikasi, bukti transaksi cetak, dan kop laporan {school.namaSekolah}.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Live Preview */}
            <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="text-xs font-semibold text-slate-600">Pratinjau Logo Saat Ini</div>
              <div className="flex items-center justify-center py-6 bg-white border border-dashed border-slate-300 rounded-lg">
                {logoPreview ? (
                  <img
                    src={logoPreview}
                    alt="Pratinjau logo baru"
                    className="w-28 h-28 object-contain"
                  />
                ) : school.logoUrl ? (
                  <img
                    src={school.logoUrl}
                    alt={`Logo ${school.namaSekolah}`}
                    className="w-28 h-28 object-contain"
                  />
                ) : (
                  <SitabLogo size={72} variant="dark" showText={false} />
                )}
              </div>
              <div className="text-[11px] text-slate-500 text-center">
                {logoPreview
                  ? `Siap disimpan: ${logoFileName}`
                  : school.logoUrl
                  ? `Logo aktif lembaga (${school.namaSekolah})`
                  : 'Menggunakan logo bawaan SITAB'}
              </div>

              <div className="pt-3 border-t border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500 mb-2">
                  Tampilan pada Sidebar Navy
                </div>
                <div className="bg-[#0B1F3A] rounded-lg px-4 py-3">
                  <SitabLogo
                    size={38}
                    variant="light"
                    logoUrl={logoPreview || school.logoUrl}
                    schoolName={school.namaSekolah}
                  />
                </div>
              </div>
            </div>

            {/* Upload Controls */}
            <div className="md:col-span-7 space-y-4">
              <div className="border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="text-sm font-bold text-[#0B1F3A]">Pilih File Logo Baru</div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Gunakan gambar berlatar transparan atau putih berbentuk persegi (rasio 1:1) agar hasil tampilan maksimal. Format yang didukung: <strong>PNG, JPG/JPEG, atau WEBP</strong> (maksimal <strong>2 MB</strong>).
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0B1F3A] bg-slate-100 border border-slate-300 hover:bg-slate-200 rounded-lg cursor-pointer">
                    <Upload className="w-4 h-4" />
                    Pilih File Gambar
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSelectLogoFile}
                      className="hidden"
                    />
                  </label>

                  {logoPreview && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleUploadLogo}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'Mengunggah...' : 'Simpan Logo Lembaga'}
                    </button>
                  )}

                  {logoPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setLogoPreview('');
                        setLogoFileName('');
                      }}
                      className="px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Batal
                    </button>
                  )}
                </div>
              </div>

              {school.logoUrl && (
                <div className="border border-red-200/80 bg-red-50/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-red-900">Kembalikan ke Logo Default</div>
                    <div className="text-[11px] text-red-700/90">
                      Menghapus logo kustom lembaga dan kembali memakai lambang standar SITAB.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDeleteLogo}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Logo Kustom
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Backup & Restore */}
      {subTab === 'backup' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#0B1F3A]">Backup Manual & Pemulihan Database</h2>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={backupNotes}
                onChange={(e) => setBackupNotes(e.target.value)}
                placeholder="Catatan backup (mis. Tutup buku Desember 2026)"
                className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleCreateBackup}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#122D52] rounded-lg"
              >
                <DatabaseBackup className="w-3.5 h-3.5" />
                Buat Backup Sekarang
              </button>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Restore dari File JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={handleUploadRestoreJson}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Riwayat Snapshot Backup</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Waktu · ID Backup</th>
                    <th className="px-4 py-3">Catatan</th>
                    <th className="px-4 py-3 text-right">Siswa · Transaksi</th>
                    <th className="px-4 py-3 text-right">Ukuran</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {backups.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        Belum ada snapshot backup manual. Klik &ldquo;Buat Backup Sekarang&rdquo; untuk membuat arsip pertama.
                      </td>
                    </tr>
                  ) : (
                    backups.map((b) => (
                      <tr key={b.BACKUP_ID} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900">{formatDateTimeId(b.CREATED_AT)}</div>
                          <div className="text-[10px] font-mono text-slate-400">{b.BACKUP_ID}</div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {b.NOTES}
                          <div className="text-[10px] text-slate-400">Oleh: @{b.CREATED_BY}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono num-tabular">
                          {formatNumber(b.TOTAL_STUDENTS)} siswa · {formatNumber(b.TOTAL_TRANSACTIONS)} trx
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                          {(b.SIZE_BYTES / 1024).toFixed(1)} KB
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            onClick={() =>
                              downloadAuthenticatedFile(
                                `/api/backups/${encodeURIComponent(b.FILENAME)}/download`,
                                b.FILENAME
                              )
                            }
                            className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Unduh
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleRestoreFromHistory(b.FILENAME)}
                            className="inline-flex items-center gap-1 text-amber-700 hover:underline font-medium"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restore
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. Audit Log */}
      {subTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Audit Log Aktivitas Sistem</h3>
              <p className="text-xs text-slate-500">
                Mencatat seluruh login, transaksi, persetujuan penarikan, migrasi, dan perubahan data.
              </p>
            </div>
            <select
              value={auditModule}
              onChange={(e) => setAuditModule(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Semua Modul</option>
              <option value="AUTH">AUTH</option>
              <option value="TRANSAKSI">TRANSAKSI</option>
              <option value="PENARIKAN">PENARIKAN</option>
              <option value="SISWA">SISWA</option>
              <option value="PENGGUNA">PENGGUNA</option>
              <option value="MIGRASI">MIGRASI</option>
              <option value="BACKUP">BACKUP</option>
              <option value="PENGATURAN">PENGATURAN</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Waktu (WIB)</th>
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Modul · Aktivitas</th>
                  <th className="px-4 py-3">Referensi</th>
                  <th className="px-4 py-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.LOG_ID} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {formatDateTimeId(log.TIMESTAMP)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">@{log.USERNAME}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-bold text-[#0B1F3A]">{log.MODUL}</span> · {log.AKTIVITAS}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{log.REFERENSI || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-700">{log.KETERANGAN}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Google Apps Script Deployment Kit */}
      {subTab === 'gas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-bold text-[#0B1F3A] px-2 pb-2 border-b border-slate-100">
              File Backend Google Apps Script
            </h3>
            <div className="space-y-1">
              {gasFiles.map((file) => (
                <button
                  key={file.name}
                  type="button"
                  onClick={() => setSelectedGasFile(file.name)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors ${
                    activeGas?.name === file.name
                      ? 'bg-[#0B1F3A] text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {file.name}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            {activeGas ? (
              <>
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                  <span className="text-xs font-mono font-bold text-[#0B1F3A]">
                    gas-backend/{activeGas.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activeGas.name, activeGas.content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md"
                  >
                    {copiedFile === activeGas.name ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Disalin!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Salin Kode
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 text-[11px] font-mono text-slate-800 bg-slate-50/40 overflow-auto max-h-[540px] leading-relaxed whitespace-pre-wrap">
                  {activeGas.content}
                </pre>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">Memuat file Google Apps Script...</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
