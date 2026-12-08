import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { PublicUser, StudentItem, WithdrawalItem } from '../types/sitab';
import { formatDateTimeId, formatRupiah } from '../utils/format';

interface WithdrawalsPageProps {
  user: PublicUser;
  onPendingCountChange?: (count: number) => void;
}

export function WithdrawalsPage({ user, onPendingCountChange }: WithdrawalsPageProps) {
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Request form
  const [siswaId, setSiswaId] = useState('');
  const [jumlah, setJumlah] = useState('');
  const [alasan, setAlasan] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Admin decision modal
  const [decisionTarget, setDecisionTarget] = useState<{
    item: WithdrawalItem;
    action: 'DISETUJUI' | 'DITOLAK';
  } | null>(null);
  const [catatanAdmin, setCatatanAdmin] = useState('');
  const [processingDecision, setProcessingDecision] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [stdRes, wdRes] = await Promise.all([
        apiRequest<{ students: StudentItem[] }>('/api/students', { query: { status: 'AKTIF' } }),
        apiRequest<{ withdrawals: WithdrawalItem[] }>('/api/withdrawals'),
      ]);
      setStudents(stdRes.students);
      setWithdrawals(wdRes.withdrawals);
      onPendingCountChange?.(wdRes.withdrawals.filter((w) => w.STATUS === 'MENUNGGU').length);
      if (stdRes.students.length > 0 && !siswaId) {
        setSiswaId(stdRes.students[0].SISWA_ID);
      }
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange, siswaId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedStudent = students.find((s) => s.SISWA_ID === siswaId) || null;

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const numJumlah = Math.round(Number(jumlah) || 0);
    if (!siswaId) {
      setError('Pilih siswa terlebih dahulu.');
      return;
    }
    if (numJumlah <= 0) {
      setError('Jumlah penarikan harus lebih dari Rp 0.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/api/withdrawals', {
        method: 'POST',
        body: {
          SISWA_ID: siswaId,
          JUMLAH_PENARIKAN: numJumlah,
          ALASAN: alasan.trim(),
        },
      });
      setSuccess(
        'Pengajuan penarikan berhasil dibuat dengan status MENUNGGU. Saldo siswa belum berkurang sampai disetujui Administrator.'
      );
      setJumlah('');
      setAlasan('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat pengajuan penarikan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecisionSubmit = async () => {
    if (!decisionTarget) return;
    setProcessingDecision(true);
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/withdrawals/${decisionTarget.item.PENGAJUAN_ID}/decision`, {
        method: 'POST',
        body: {
          decision: decisionTarget.action,
          CATATAN_ADMIN: catatanAdmin.trim(),
        },
      });
      setSuccess(
        decisionTarget.action === 'DISETUJUI'
          ? `Penarikan ${decisionTarget.item.NAMA_SISWA} sebesar ${formatRupiah(decisionTarget.item.JUMLAH_PENARIKAN)} telah DISETUJUI dan tercatat sebagai transaksi debit.`
          : `Pengajuan penarikan ${decisionTarget.item.NAMA_SISWA} telah DITOLAK tanpa mengurangi saldo.`
      );
      setDecisionTarget(null);
      setCatatanAdmin('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses keputusan.');
    } finally {
      setProcessingDecision(false);
    }
  };

  return (
    <div className="space-y-6">
      {user.ROLE === 'PETUGAS' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3.5 flex items-start gap-2.5 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            <strong>Kewenangan Petugas:</strong> Anda dapat membantu mencatat pengajuan penarikan
            baru, namun persetujuan atau penolakan penarikan hanya dapat dilakukan oleh{' '}
            <strong>Administrator</strong> (divalidasi ketat di backend).
          </span>
        </div>
      )}

      {/* Create Withdrawal Request Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="mb-4 pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-[#0B1F3A]">Buat Pengajuan Penarikan Dana</h2>
          <p className="text-xs text-slate-500">
            Pengajuan baru berstatus <strong>MENUNGGU</strong> dan tidak langsung memotong saldo
            sebelum disetujui Administrator.
          </p>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmitRequest} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Pilih Siswa</label>
            <select
              required
              value={siswaId}
              onChange={(e) => setSiswaId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Pilih Siswa --</option>
              {students.map((s) => (
                <option key={s.SISWA_ID} value={s.SISWA_ID}>
                  {s.NAMA_SISWA} · Kls {s.KELAS_NAMA} ({formatRupiah(s.SALDO_AKHIR)})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Jumlah Penarikan (Rp)
              {selectedStudent && (
                <span className="font-normal text-slate-500">
                  {' '}
                  · Maks {formatRupiah(selectedStudent.SALDO_AKHIR)}
                </span>
              )}
            </label>
            <input
              type="number"
              required
              min={1000}
              step={500}
              value={jumlah}
              onChange={(e) => setJumlah(e.target.value)}
              placeholder="Contoh: 50000"
              className="w-full px-3 py-2 text-sm font-mono num-tabular border border-slate-300 rounded-lg"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Alasan Penarikan</label>
            <input
              type="text"
              required
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              placeholder="Contoh: Pembayaran seragam / kebutuhan sekolah"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#122D52] disabled:opacity-60 rounded-lg"
            >
              {submitting ? 'Mengirim...' : 'Ajukan Penarikan'}
            </button>
          </div>
        </form>
      </div>

      {/* Withdrawal Requests & Approval Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-[#0B1F3A]">Daftar Pengajuan & Persetujuan Penarikan</h3>
          <p className="text-xs text-slate-500">
            Backend mengecek kecukupan saldo secara langsung dan mencegah persetujuan ganda.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Tanggal · ID</th>
                <th className="px-4 py-3">Siswa & Kelas</th>
                <th className="px-4 py-3 text-right">Pengajuan</th>
                <th className="px-4 py-3 text-right">Saldo Saat Ini</th>
                <th className="px-4 py-3">Alasan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Catatan Admin</th>
                {user.ROLE === 'ADMIN' && <th className="px-4 py-3 text-right">Keputusan</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Memuat pengajuan penarikan...
                  </td>
                </tr>
              ) : withdrawals.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Belum ada pengajuan penarikan dana.
                  </td>
                </tr>
              ) : (
                withdrawals.map((w) => (
                  <tr key={w.PENGAJUAN_ID} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-slate-800">{formatDateTimeId(w.TANGGAL_PENGAJUAN)}</div>
                      <div className="text-[10px] font-mono text-slate-400">{w.PENGAJUAN_ID}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{w.NAMA_SISWA}</div>
                      <div className="text-[11px] text-slate-500">Kelas {w.KELAS_NAMA}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono num-tabular font-bold text-[#0B1F3A]">
                      {formatRupiah(w.JUMLAH_PENARIKAN)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono num-tabular text-slate-700">
                      {formatRupiah(w.SALDO_SAAT_INI)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-[200px]">{w.ALASAN}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          w.STATUS === 'DISETUJUI'
                            ? 'text-emerald-700'
                            : w.STATUS === 'DITOLAK'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {w.STATUS}
                      </span>
                      {w.TRANSAKSI_ID && (
                        <div className="text-[10px] font-mono text-slate-400">{w.TRANSAKSI_ID}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[180px]">
                      <div>{w.CATATAN_ADMIN || '-'}</div>
                      {w.DIPROSES_OLEH_NAMA && w.DIPROSES_OLEH_NAMA !== '-' && (
                        <div className="text-[10px] text-slate-400">Oleh: {w.DIPROSES_OLEH_NAMA}</div>
                      )}
                    </td>
                    {user.ROLE === 'ADMIN' && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {w.STATUS === 'MENUNGGU' ? (
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionTarget({ item: w, action: 'DISETUJUI' });
                                setCatatanAdmin('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Setujui
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionTarget({ item: w, action: 'DITOLAK' });
                                setCatatanAdmin('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Tolak
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Selesai</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Decision Confirmation Dialog */}
      {decisionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0B1F3A]">
              {decisionTarget.action === 'DISETUJUI'
                ? 'Setujui Penarikan Dana?'
                : 'Tolak Pengajuan Penarikan?'}
            </h3>
            <div className="text-xs text-slate-600 space-y-1 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div>
                Siswa: <strong className="text-slate-900">{decisionTarget.item.NAMA_SISWA}</strong> (Kelas{' '}
                {decisionTarget.item.KELAS_NAMA})
              </div>
              <div>
                Jumlah Penarikan:{' '}
                <strong className="font-mono text-[#0B1F3A]">
                  {formatRupiah(decisionTarget.item.JUMLAH_PENARIKAN)}
                </strong>
              </div>
              <div>
                Saldo Tersedia:{' '}
                <strong className="font-mono text-emerald-700">
                  {formatRupiah(decisionTarget.item.SALDO_SAAT_INI)}
                </strong>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Administrator
              </label>
              <input
                type="text"
                value={catatanAdmin}
                onChange={(e) => setCatatanAdmin(e.target.value)}
                placeholder={
                  decisionTarget.action === 'DISETUJUI'
                    ? 'Contoh: Dana diserahkan tunai ke orang tua'
                    : 'Contoh: Saldo perlu disisakan untuk ujian'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={processingDecision}
                onClick={handleDecisionSubmit}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${
                  decisionTarget.action === 'DISETUJUI'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {processingDecision ? 'Memproses...' : `Konfirmasi ${decisionTarget.action}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
