import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Play,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import type { MigrationIssueItem, MigrationSummaryItem, StudentItem } from '../types/sitab';
import { formatDateTimeId, formatNumber, formatRupiah } from '../utils/format';

interface PreviewResponse {
  sourceName: string;
  detectedHeaders: string[];
  mappedColumns: Array<{ sourceHeader: string; mappedTo: string; note?: string }>;
  totalRows: number;
  validCount: number;
  uniqueStudentsCount: number;
  issues: MigrationIssueItem[];
  reconciliation: {
    sourceWajib: number;
    sourceReguler: number;
    sourcePotongan: number;
    validWajib: number;
    validReguler: number;
    validPotongan: number;
    issueWajib: number;
    issueReguler: number;
    issuePotongan: number;
    duplicateCount: number;
    missingStudentCount: number;
    zeroRowCount: number;
  };
}

export function MigrationPage() {
  const [summary, setSummary] = useState<MigrationSummaryItem | null>(null);
  const [issues, setIssues] = useState<MigrationIssueItem[]>([]);
  const [hasDefaultFile, setHasDefaultFile] = useState(false);
  const [students, setStudents] = useState<StudentItem[]>([]);

  // Upload & Sheet preview
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadedMatrix, setUploadedMatrix] = useState<string[][] | null>(null);
  const [usingDefault, setUsingDefault] = useState(false);

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Issue resolution map (issueId -> selected siswaId)
  const [resolveStudentMap, setResolveStudentMap] = useState<Record<string, string>>({});

  const loadStatus = useCallback(async () => {
    const [stRes, stdRes] = await Promise.all([
      apiRequest<{
        summary: MigrationSummaryItem | null;
        issues: MigrationIssueItem[];
        hasDefaultSourceFile: boolean;
      }>('/api/migration/status'),
      apiRequest<{ students: StudentItem[] }>('/api/students'),
    ]);
    setSummary(stRes.summary);
    setIssues(stRes.issues);
    setHasDefaultFile(stRes.hasDefaultSourceFile);
    setStudents(stdRes.students);
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { raw: false });
      setWorkbook(wb);
      setSheetNames(wb.SheetNames);
      setUploadedFileName(file.name);
      setUsingDefault(false);
      const firstSheet = wb.SheetNames[0];
      setSelectedSheet(firstSheet);
      const matrix = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[firstSheet], {
        header: 1,
        defval: '',
      }) as string[][];
      setUploadedMatrix(matrix);
      await runPreview(false, matrix, `${file.name} [${firstSheet}]`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSheetChange = async (sheetName: string) => {
    if (!workbook) return;
    setSelectedSheet(sheetName);
    const matrix = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: '',
    }) as string[][];
    setUploadedMatrix(matrix);
    await runPreview(false, matrix, `${uploadedFileName} [${sheetName}]`);
  };

  const runPreview = async (useDefault: boolean, matrix?: string[][], sourceName?: string) => {
    setBusy(true);
    setError('');
    setProgress(35);
    try {
      const res = await apiRequest<PreviewResponse>('/api/migration/preview', {
        method: 'POST',
        body: useDefault
          ? { useDefaultFile: true }
          : { useDefaultFile: false, matrix, sourceName },
      });
      setPreview(res);
      setUsingDefault(useDefault);
      setProgress(100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menganalisis file migrasi.');
      setProgress(0);
    } finally {
      setBusy(false);
    }
  };

  const handleCommitMigration = async () => {
    if (!preview) return;
    setBusy(true);
    setError('');
    setNotice('');
    setProgress(25);
    try {
      const res = await apiRequest<{ summary: MigrationSummaryItem; issuesCount: number }>(
        '/api/migration/commit',
        {
          method: 'POST',
          body: usingDefault
            ? { useDefaultFile: true }
            : { useDefaultFile: false, matrix: uploadedMatrix, sourceName: preview.sourceName },
        }
      );
      setProgress(100);
      setNotice(
        `Migrasi selesai! ${formatNumber(res.summary.IMPORTED_ROWS)} transaksi baru masuk, ${formatNumber(res.summary.UNIQUE_STUDENTS_CREATED)} siswa baru dibuat, ${formatNumber(res.issuesCount)} baris masuk daftar verifikasi.`
      );
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan hasil migrasi.');
      setProgress(0);
    } finally {
      setBusy(false);
    }
  };

  const handleResolveIssue = async (issueId: string, action: 'IMPORT' | 'DISMISS') => {
    setError('');
    try {
      await apiRequest(`/api/migration/issues/${issueId}/resolve`, {
        method: 'POST',
        body: {
          action,
          siswaId: action === 'IMPORT' ? resolveStudentMap[issueId] : undefined,
        },
      });
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses baris verifikasi.');
    }
  };

  const unresolvedIssues = issues.filter((i) => !i.RESOLVED);

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {/* Last Migration Reconciliation Banner */}
      {summary && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Status Migrasi & Rekonsiliasi Database Aktif
              </div>
              <h2 className="text-base font-bold text-[#0B1F3A] mt-0.5">{summary.SOURCE_FILE}</h2>
            </div>
            <div className="text-xs text-slate-500">
              Terakhir diproses: {formatDateTimeId(summary.LAST_IMPORTED_AT)}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-slate-500">Total Baris Sumber</div>
              <div className="text-lg font-mono font-bold text-[#0B1F3A]">
                {formatNumber(summary.TOTAL_SOURCE_ROWS)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Transaksi Valid Masuk</div>
              <div className="text-lg font-mono font-bold text-emerald-700">
                {formatNumber(summary.IMPORTED_ROWS)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Duplikat / Anomali Ditandai</div>
              <div className="text-lg font-mono font-bold text-amber-700">
                {formatNumber(summary.SKIPPED_ROWS)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Total Rekonsiliasi (Wajib + Reguler)</div>
              <div className="text-base font-mono font-bold text-[#1D4ED8]">
                {formatRupiah(summary.IMPORTED_WAJIB_TOTAL + summary.IMPORTED_REGULER_TOTAL)}
              </div>
              <div className="text-[11px] text-slate-500">
                Sumber: {formatRupiah(summary.SOURCE_WAJIB_TOTAL + summary.SOURCE_REGULER_TOTAL)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload / Analyze Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-[#0B1F3A]">
            Migrasi File Excel / CSV (TRANSAKSI TABUNGAN MI MUSLIMAT NU.xlsx)
          </h3>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Otomatis mengenali format multi-kolom kelas (termasuk koreksi typo <code>KEAS 5B</code>{' '}
            menjadi <code>KELAS 5B</code>), membersihkan nomor urut di depan nama siswa tanpa
            menganggapnya NIS, menjaga timestamp asli, serta memisahkan transaksi ganda dan baris
            bermasalah untuk verifikasi Admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer">
            <Upload className="w-4 h-4" />
            Upload File Excel (.xlsx / .csv)
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          {hasDefaultFile && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runPreview(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0B1F3A] bg-slate-100 border border-slate-300 hover:bg-slate-200 rounded-lg"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Analisis Ulang File MI Muslimat NU Bawaan
            </button>
          )}

          {sheetNames.length > 1 && (
            <select
              value={selectedSheet}
              onChange={(e) => handleSheetChange(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {sheetNames.map((name) => (
                <option key={name} value={name}>
                  Sheet: {name}
                </option>
              ))}
            </select>
          )}
        </div>

        {progress > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Progres analisis & validasi</span>
              <span className="font-mono font-semibold">{progress}%</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1D4ED8] transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Preview Analysis & Column Mapping */}
        {preview && (
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-[#0B1F3A]">
                  Pratinjau & Rekonsiliasi: {preview.sourceName}
                </h4>
                <p className="text-xs text-slate-500">
                  {formatNumber(preview.validCount)} baris valid · {formatNumber(preview.uniqueStudentsCount)} siswa unik ·{' '}
                  {formatNumber(preview.issues.length)} baris anomali/duplikat terdeteksi
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleCommitMigration}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg"
              >
                <Play className="w-3.5 h-3.5" />
                {busy ? 'Memproses...' : 'Jalankan Migrasi ke Database'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-[#0B1F3A] mb-1">Total File Sumber</div>
                <div>Wajib: <span className="font-mono font-semibold">{formatRupiah(preview.reconciliation.sourceWajib)}</span></div>
                <div>Reguler: <span className="font-mono font-semibold">{formatRupiah(preview.reconciliation.sourceReguler)}</span></div>
                <div>Potongan: <span className="font-mono font-semibold">{formatRupiah(preview.reconciliation.sourcePotongan)}</span></div>
              </div>
              <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
                <div className="font-bold text-emerald-900 mb-1">Total Baris Valid Siap Masuk</div>
                <div>Wajib: <span className="font-mono font-semibold">{formatRupiah(preview.reconciliation.validWajib)}</span></div>
                <div>Reguler: <span className="font-mono font-semibold">{formatRupiah(preview.reconciliation.validReguler)}</span></div>
                <div>Potongan: <span className="font-mono font-semibold">{formatRupiah(preview.reconciliation.validPotongan)}</span></div>
              </div>
              <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200">
                <div className="font-bold text-amber-900 mb-1">Baris Perlu Verifikasi Admin</div>
                <div>Nama Kosong: <span className="font-mono font-semibold">{preview.reconciliation.missingStudentCount} baris</span></div>
                <div>Duplikat Identik: <span className="font-mono font-semibold">{preview.reconciliation.duplicateCount} baris</span></div>
                <div>Nominal Nol (0): <span className="font-mono font-semibold">{preview.reconciliation.zeroRowCount} baris</span></div>
              </div>
            </div>

            {/* Column Mapping */}
            <div>
              <div className="text-xs font-bold text-slate-700 mb-2">Identifikasi & Pemetaan Kolom Otomatis</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {preview.mappedColumns.map((col, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex flex-col"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-slate-700">{col.sourceHeader}</span>
                      <span className="font-semibold text-[#1D4ED8]">→ {col.mappedTo}</span>
                    </div>
                    {col.note && (
                      <span className="text-[11px] text-amber-700 mt-0.5">{col.note}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Problematic / Duplicate Rows Verification Queue */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Daftar Verifikasi Baris Bermasalah & Duplikat ({unresolvedIssues.length} menunggu)
            </h3>
            <p className="text-xs text-slate-500">
              Baris dengan nama siswa kosong atau terindikasi duplikat tidak langsung masuk saldo
              sebelum diverifikasi Administrator.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Baris</th>
                <th className="px-4 py-3">Tanggal · Sesi</th>
                <th className="px-4 py-3">Kelas / Nama Sumber</th>
                <th className="px-4 py-3 text-right">Wajib / Reguler / Pot.</th>
                <th className="px-4 py-3">Alasan Deteksi</th>
                <th className="px-4 py-3">Verifikasi Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {unresolvedIssues.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    <Database className="w-5 h-5 mx-auto mb-1 text-emerald-600" />
                    Seluruh baris migrasi sudah terverifikasi.
                  </td>
                </tr>
              ) : (
                unresolvedIssues.slice(0, 60).map((issue) => (
                  <tr key={issue.ISSUE_ID} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-slate-500">#{issue.SOURCE_ROW}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-mono">{issue.TANGGAL_TRANSAKSI || '-'}</div>
                      <div className="text-[11px] text-slate-400">
                        {issue.SESI} · {issue.PENGIMPUT}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">
                        {issue.NAMA_RAW || '(Nama Kosong)'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Kelas sumber: {issue.KELAS_RAW || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular whitespace-nowrap">
                      <div>W: {formatRupiah(issue.TABUNGAN_WAJIB)}</div>
                      <div>R: {formatRupiah(issue.TABUNGAN_REGULER)}</div>
                      {issue.POTONGAN > 0 && (
                        <div className="text-amber-700">P: {formatRupiah(issue.POTONGAN)}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 max-w-[220px]">
                      <div className="font-bold text-amber-800">{issue.REASON}</div>
                      <div className="text-[11px] text-slate-600">{issue.MESSAGE}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-col sm:flex-row gap-1.5">
                        <select
                          value={resolveStudentMap[issue.ISSUE_ID] || ''}
                          onChange={(e) =>
                            setResolveStudentMap((prev) => ({
                              ...prev,
                              [issue.ISSUE_ID]: e.target.value,
                            }))
                          }
                          className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white max-w-[160px]"
                        >
                          <option value="">Pilih siswa...</option>
                          {students.map((s) => (
                            <option key={s.SISWA_ID} value={s.SISWA_ID}>
                              {s.KELAS_NAMA} - {s.NAMA_SISWA}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleResolveIssue(issue.ISSUE_ID, 'IMPORT')}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded whitespace-nowrap"
                        >
                          Masukkan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveIssue(issue.ISSUE_ID, 'DISMISS')}
                          className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap"
                        >
                          Abaikan
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
