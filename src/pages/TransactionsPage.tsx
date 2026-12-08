import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Printer,
  Save,
  Search,
} from 'lucide-react';
import { apiRequest, ApiError } from '../services/api';
import type {
  ClassItem,
  PublicUser,
  SchoolInfo,
  SessionPeriod,
  StudentItem,
  TransactionItem,
} from '../types/sitab';
import { formatDateId, formatRupiah, todayJakartaYmd } from '../utils/format';
import { ReceiptModal } from '../components/ReceiptModal';

interface TransactionsPageProps {
  user: PublicUser;
  school: SchoolInfo;
}

export function TransactionsPage({ user, school }: TransactionsPageProps) {
  const canInput = user.ROLE === 'ADMIN' || user.ROLE === 'PETUGAS';

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [totalTx, setTotalTx] = useState(0);
  const [loadingList, setLoadingList] = useState(true);

  // Input form state
  const [tanggal, setTanggal] = useState(todayJakartaYmd());
  const [selectedKelasId, setSelectedKelasId] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [selectedSiswaId, setSelectedSiswaId] = useState('');
  const [wajib, setWajib] = useState(String(school.nominalWajibDefault || 2000));
  const [reguler, setReguler] = useState('0');
  const [potongan, setPotongan] = useState('0');
  const [keterangan, setKeterangan] = useState('');
  const [sesi, setSesi] = useState<SessionPeriod>(new Date().getHours() >= 12 ? 'SIANG' : 'PAGI');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // History filters
  const [filterKelasId, setFilterKelasId] = useState('');
  const [filterSesi, setFilterSesi] = useState('');
  const [filterSearch, setFilterSearch] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // Receipt modal
  const [receiptData, setReceiptData] = useState<{
    tx: TransactionItem;
    saldoSetelah?: number;
  } | null>(null);

  // Cancel confirmation modal (no window.confirm)
  const [cancelTarget, setCancelTarget] = useState<TransactionItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const loadMasterData = useCallback(async () => {
    const [clsRes, stdRes] = await Promise.all([
      apiRequest<{ classes: ClassItem[] }>('/api/classes'),
      apiRequest<{ students: StudentItem[] }>('/api/students', { query: { status: 'AKTIF' } }),
    ]);
    setClasses(clsRes.classes);
    setStudents(stdRes.students);
    if (clsRes.classes.length > 0 && !selectedKelasId) {
      setSelectedKelasId(clsRes.classes[0].KELAS_ID);
    }
  }, [selectedKelasId]);

  const loadTransactions = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await apiRequest<{ total: number; transactions: TransactionItem[] }>(
        '/api/transactions',
        {
          query: {
            kelasId: filterKelasId,
            sesi: filterSesi,
            search: filterSearch,
            dateFrom: filterDateFrom,
            dateTo: filterDateTo,
            limit: 120,
          },
        }
      );
      setTransactions(res.transactions);
      setTotalTx(res.total);
    } finally {
      setLoadingList(false);
    }
  }, [filterKelasId, filterSesi, filterSearch, filterDateFrom, filterDateTo]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const classStudents = useMemo(() => {
    return students.filter((s) => {
      if (selectedKelasId && s.KELAS_ID !== selectedKelasId) return false;
      if (studentQuery.trim()) {
        return s.NAMA_SISWA.toLowerCase().includes(studentQuery.trim().toLowerCase());
      }
      return true;
    });
  }, [students, selectedKelasId, studentQuery]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.SISWA_ID === selectedSiswaId) || null,
    [students, selectedSiswaId]
  );

  // Live preview calculations (backend recomputes authoritatively)
  const numWajib = Math.max(0, Number(wajib) || 0);
  const numReguler = Math.max(0, Number(reguler) || 0);
  const numPotongan = Math.max(0, Number(potongan) || 0);
  const previewKredit = numWajib + numReguler;
  const previewNetto = previewKredit - numPotongan;

  const submitTransaction = async (allowDuplicate = false) => {
    setFormError('');
    setDuplicateWarning('');
    setFormSuccess('');

    if (!selectedSiswaId) {
      setFormError('Silakan pilih nama siswa terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ transaction: TransactionItem; saldoSetelah: number }>(
        '/api/transactions',
        {
          method: 'POST',
          body: {
            TANGGAL_TRANSAKSI: tanggal,
            KELAS_ID: selectedKelasId,
            SISWA_ID: selectedSiswaId,
            TABUNGAN_WAJIB: numWajib,
            TABUNGAN_REGULER: numReguler,
            POTONGAN: numPotongan,
            KETERANGAN: keterangan.trim(),
            SESI: sesi,
            ALLOW_DUPLICATE: allowDuplicate,
          },
        }
      );

      setFormSuccess(
        `Transaksi ${res.transaction.TRANSAKSI_ID} tersimpan. Saldo ${res.transaction.NAMA_SISWA}: ${formatRupiah(res.saldoSetelah)}.`
      );
      setReceiptData({ tx: res.transaction, saldoSetelah: res.saldoSetelah });
      setReguler('0');
      setPotongan('0');
      setKeterangan('');
      await Promise.all([loadTransactions(), loadMasterData()]);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_TRANSACTION') {
        setDuplicateWarning(err.message);
      } else {
        setFormError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitTransaction(false);
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      await apiRequest(`/api/transactions/${cancelTarget.TRANSAKSI_ID}/cancel`, {
        method: 'POST',
        body: { alasan: cancelReason.trim() || 'Dibatalkan Administrator' },
      });
      setCancelTarget(null);
      setCancelReason('');
      await Promise.all([loadTransactions(), loadMasterData()]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membatalkan transaksi.');
    }
  };

  return (
    <div className="space-y-6">
      {canInput && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="mb-5 pb-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Formulir Input Transaksi Tabungan</h2>
              <p className="text-xs text-slate-500">
                Pengimput aktif: <strong className="text-slate-800">{user.NAMA_LENGKAP}</strong> ·
                Semua rumus saldo dihitung otomatis di backend
              </p>
            </div>
            {selectedStudent && (
              <div className="text-xs sm:text-right">
                <span className="text-slate-500">Saldo saat ini ({selectedStudent.NAMA_SISWA}): </span>
                <span className="font-mono num-tabular font-bold text-[#1D4ED8]">
                  {formatRupiah(selectedStudent.SALDO_AKHIR)}
                </span>
              </div>
            )}
          </div>

          {formError && (
            <div className="mb-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {duplicateWarning && (
            <div className="mb-4 p-4 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <div className="font-bold">Peringatan Transaksi Ganda Terdeteksi</div>
                  <p className="mt-0.5">{duplicateWarning}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => submitTransaction(true)}
                  className="px-3 py-1.5 font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md"
                >
                  Tetap Simpan (Konfirmasi Setoran Ganda)
                </button>
                <button
                  type="button"
                  onClick={() => setDuplicateWarning('')}
                  className="px-3 py-1.5 font-semibold text-amber-900 bg-white border border-amber-300 rounded-md"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {formSuccess && (
            <div className="mb-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formSuccess}</span>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  1. Tanggal Menabung
                </label>
                <input
                  type="date"
                  required
                  value={tanggal}
                  onChange={(e) => setTanggal(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  2. Pilih Kelas
                </label>
                <select
                  value={selectedKelasId}
                  onChange={(e) => {
                    setSelectedKelasId(e.target.value);
                    setSelectedSiswaId('');
                    setStudentQuery('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1D4ED8]"
                >
                  {classes.map((k) => (
                    <option key={k.KELAS_ID} value={k.KELAS_ID}>
                      Kelas {k.NAMA_KELAS} ({k.JUMLAH_SISWA || 0} siswa)
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  3. Pilih Nama Siswa (Otomatis sesuai kelas)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Cari nama siswa..."
                    className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                  <select
                    required
                    value={selectedSiswaId}
                    onChange={(e) => setSelectedSiswaId(e.target.value)}
                    className="sm:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1D4ED8]"
                  >
                    <option value="">-- Pilih Siswa ({classStudents.length}) --</option>
                    {classStudents.map((s) => (
                      <option key={s.SISWA_ID} value={s.SISWA_ID}>
                        {s.NAMA_SISWA} (Saldo: {formatRupiah(s.SALDO_AKHIR)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  4. Tabungan Wajib (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={wajib}
                  onChange={(e) => setWajib(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono num-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  5. Tabungan Reguler (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={reguler}
                  onChange={(e) => setReguler(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono num-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  6. Potongan (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={potongan}
                  onChange={(e) => setPotongan(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono num-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  8. Sesi Pelayanan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['PAGI', 'SIANG'] as SessionPeriod[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSesi(opt)}
                      className={`py-2 text-xs font-semibold rounded-lg border transition-colors ${
                        sesi === opt
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  7. Keterangan (Opsional — mis. SPP, Buku, Kalender)
                </label>
                <input
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Contoh: Setoran rutin / Potongan SPP Oktober"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="text-slate-500">Total Kredit</div>
                  <div className="font-mono num-tabular font-bold text-slate-900">
                    {formatRupiah(previewKredit)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">Dampak Saldo</div>
                  <div
                    className={`font-mono num-tabular font-extrabold text-sm ${
                      previewNetto >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatRupiah(previewNetto)}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  {submitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Transaction History & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Riwayat Transaksi Tabungan</h3>
              <p className="text-xs text-slate-500">
                Menampilkan {transactions.length} dari {totalTx.toLocaleString('id-ID')} transaksi sesuai hak akses Anda
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Cari siswa / ID / ket..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={filterKelasId}
              onChange={(e) => setFilterKelasId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Semua Kelas</option>
              {classes.map((k) => (
                <option key={k.KELAS_ID} value={k.KELAS_ID}>
                  Kelas {k.NAMA_KELAS}
                </option>
              ))}
            </select>
            <select
              value={filterSesi}
              onChange={(e) => setFilterSesi(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Semua Sesi</option>
              <option value="PAGI">PAGI</option>
              <option value="SIANG">SIANG</option>
            </select>
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              aria-label="Dari tanggal"
            />
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              aria-label="Sampai tanggal"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Siswa & Kelas</th>
                <th className="px-4 py-3">Jenis</th>
                <th className="px-4 py-3 text-right">Wajib</th>
                <th className="px-4 py-3 text-right">Reguler</th>
                <th className="px-4 py-3 text-right">Potongan</th>
                <th className="px-4 py-3 text-right">Penarikan</th>
                <th className="px-4 py-3 text-right">Dampak Saldo</th>
                <th className="px-4 py-3">Keterangan · Sesi</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingList ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                    Memuat transaksi...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada transaksi yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr
                    key={tx.TRANSAKSI_ID}
                    className={`hover:bg-slate-50 ${tx.STATUS === 'BATAL' ? 'opacity-55 bg-red-50/40' : ''}`}
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-mono num-tabular text-slate-800">
                        {formatDateId(tx.TANGGAL_TRANSAKSI)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">{tx.TRANSAKSI_ID}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{tx.NAMA_SISWA}</div>
                      <div className="text-[11px] text-slate-500">Kelas {tx.KELAS_NAMA}</div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          tx.STATUS === 'BATAL'
                            ? 'text-red-700 line-through'
                            : tx.JENIS_TRANSAKSI === 'PENARIKAN'
                            ? 'text-red-700'
                            : 'text-[#0B1F3A]'
                        }`}
                      >
                        {tx.JENIS_TRANSAKSI}
                      </span>
                      {tx.STATUS === 'BATAL' && (
                        <div className="text-[10px] font-bold text-red-600">BATAL</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular">
                      {formatRupiah(tx.TABUNGAN_WAJIB)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular">
                      {formatRupiah(tx.TABUNGAN_REGULER)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular text-amber-700">
                      {tx.POTONGAN > 0 ? formatRupiah(tx.POTONGAN) : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular text-red-700">
                      {tx.JUMLAH_PENARIKAN > 0 ? formatRupiah(tx.JUMLAH_PENARIKAN) : '-'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono num-tabular font-bold ${
                        tx.SALDO_DAMPAK >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatRupiah(tx.SALDO_DAMPAK)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 max-w-[200px]">
                      <div className="truncate">{tx.KETERANGAN || '-'}</div>
                      <div className="text-[11px] text-slate-400">
                        {tx.SESI} · {tx.PENGIMPUT_LABEL}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setReceiptData({ tx })}
                        className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Bukti
                      </button>
                      {user.ROLE === 'ADMIN' && tx.STATUS === 'AKTIF' && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(tx)}
                          className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Batal
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cancel confirmation dialog */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0B1F3A]">Batalkan Transaksi?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Transaksi <strong>{cancelTarget.TRANSAKSI_ID}</strong> atas nama{' '}
              <strong>{cancelTarget.NAMA_SISWA}</strong> akan ditandai sebagai{' '}
              <strong>BATAL</strong> dan tidak lagi dihitung ke saldo siswa. Riwayat tetap tersimpan
              untuk audit.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan Pembatalan</label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Salah input nominal"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                Konfirmasi Batalkan
              </button>
            </div>
          </div>
        </div>
      )}

      <ReceiptModal
        transaction={receiptData?.tx || null}
        saldoSetelah={receiptData?.saldoSetelah}
        school={school}
        onClose={() => setReceiptData(null)}
      />
    </div>
  );
}
