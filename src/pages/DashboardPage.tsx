import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownUp,
  Banknote,
  Clock,
  GraduationCap,
  Printer,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import type {
  DashboardResponse,
  PageKey,
  PublicUser,
  SchoolInfo,
  TransactionItem,
} from '../types/sitab';
import { formatDateId, formatNumber, formatRupiah } from '../utils/format';
import { ReceiptModal } from '../components/ReceiptModal';

interface DashboardPageProps {
  user: PublicUser;
  school: SchoolInfo;
  onNavigate: (page: PageKey) => void;
  onPendingCountChange?: (count: number) => void;
}

const CHART_COLORS = ['#0B1F3A', '#1D4ED8', '#C89B3C', '#0F766E'];

export function DashboardPage({
  user,
  school,
  onNavigate,
  onPendingCountChange,
}: DashboardPageProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receiptTx, setReceiptTx] = useState<TransactionItem | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<DashboardResponse>('/api/dashboard')
      .then((res) => {
        if (!active) return;
        setData(res);
        onPendingCountChange?.(res.stats.pengajuanMenunggu);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onPendingCountChange]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {error || 'Data dashboard tidak tersedia.'}
      </div>
    );
  }

  const { stats, charts, recentTransactions, childSummaries } = data;

  // Parent-specific simplified, clear view supporting multiple children
  if (user.ROLE === 'ORANG_TUA') {
    return (
      <div className="space-y-6">
        <div className="bg-[#0B1F3A] text-white rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#E8C97A]">
              Portal Orang Tua · {school.namaSekolah}
            </div>
            <h2 className="text-xl font-bold mt-1">Ringkasan Tabungan Putra/Putri Anda</h2>
            <p className="text-xs text-slate-300 mt-1">
              Menampilkan {childSummaries.length} siswa terhubung dengan akun Anda.
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-xs text-slate-300">Total Saldo Keseluruhan</div>
            <div className="text-2xl font-extrabold font-mono num-tabular text-[#E8C97A] mt-0.5">
              {formatRupiah(stats.totalSaldo)}
            </div>
          </div>
        </div>

        {childSummaries.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            Belum ada data siswa yang ditautkan ke akun orang tua ini. Silakan hubungi Administrator
            madrasah untuk menautkan anak Anda.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {childSummaries.map((child) => (
              <div key={child.SISWA_ID} className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-xs text-slate-500">Kelas {child.KELAS_NAMA}</div>
                    <h3 className="text-base font-bold text-[#0B1F3A] mt-0.5">{child.NAMA_SISWA}</h3>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">Saldo Akhir</div>
                    <div className="text-lg font-extrabold font-mono num-tabular text-[#1D4ED8]">
                      {formatRupiah(child.SALDO_AKHIR)}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 text-xs">
                  <div>
                    <div className="text-slate-500">Wajib</div>
                    <div className="font-mono num-tabular font-semibold text-slate-900 mt-0.5">
                      {formatRupiah(child.TOTAL_WAJIB)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Reguler</div>
                    <div className="font-mono num-tabular font-semibold text-slate-900 mt-0.5">
                      {formatRupiah(child.TOTAL_REGULER)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Potongan</div>
                    <div className="font-mono num-tabular font-semibold text-amber-700 mt-0.5">
                      {formatRupiah(child.TOTAL_POTONGAN)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Penarikan</div>
                    <div className="font-mono num-tabular font-semibold text-red-700 mt-0.5">
                      {formatRupiah(child.TOTAL_PENARIKAN)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('penarikan')}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
          >
            Ajukan / Lihat Riwayat Penarikan
          </button>
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="px-4 py-2.5 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Lihat Rekap Bulanan & Buku Tabungan
          </button>
        </div>

        <RecentTransactionsTable
          transactions={recentTransactions}
          onPrint={setReceiptTx}
        />
        <ReceiptModal transaction={receiptTx} school={school} onClose={() => setReceiptTx(null)} />
      </div>
    );
  }

  // Admin, Petugas, and Guru Dashboards
  return (
    <div className="space-y-6">
      {/* Quick Action Bar for Petugas / Admin */}
      {(user.ROLE === 'ADMIN' || user.ROLE === 'PETUGAS') && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
          <div className="text-xs text-slate-600">
            Total <span className="font-mono font-bold text-[#0B1F3A]">{formatNumber(stats.totalTransaksi)}</span>{' '}
            transaksi aktif tercatat pada database {school.namaSekolah}.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('transaksi')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg whitespace-nowrap"
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
              Input Setoran Baru
            </button>
            {user.ROLE === 'ADMIN' && stats.pengajuanMenunggu > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('penarikan')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-[#FAF3E0] border border-[#C89B3C]/50 hover:bg-[#f4e8c4] rounded-lg whitespace-nowrap"
              >
                <Banknote className="w-3.5 h-3.5 text-[#A87E28]" />
                {stats.pengajuanMenunggu} Penarikan Menunggu
              </button>
            )}
          </div>
        </div>
      )}

      {/* 8 KPI Cards (Admin) / Role-scoped KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Saldo Siswa"
          value={formatRupiah(stats.totalSaldo)}
          sub="Wajib + Reguler - Potongan - Penarikan"
          icon={Wallet}
          highlight
        />
        <StatCard
          label="Total Tabungan Wajib"
          value={formatRupiah(stats.totalWajib)}
          sub="Akumulasi setoran wajib aktif"
          icon={TrendingUp}
        />
        <StatCard
          label="Total Tabungan Reguler"
          value={formatRupiah(stats.totalReguler)}
          sub="Akumulasi setoran reguler aktif"
          icon={TrendingUp}
        />
        <StatCard
          label="Total Potongan"
          value={formatRupiah(stats.totalPotongan)}
          sub="SPP, buku, kegiatan & lainnya"
          icon={ArrowDownUp}
        />
        <StatCard
          label="Total Penarikan Disetujui"
          value={formatRupiah(stats.totalPenarikan)}
          sub="Penarikan sah yang sudah didebit"
          icon={Banknote}
        />
        <StatCard
          label="Jumlah Siswa Aktif"
          value={`${formatNumber(stats.jumlahSiswa)} Siswa`}
          sub={user.ROLE === 'GURU' ? 'Siswa pada kelas binaan Anda' : 'Seluruh kelas 1A - 6B'}
          icon={GraduationCap}
        />
        <StatCard
          label="Transaksi Hari Ini"
          value={`${formatNumber(stats.transaksiHariIni)} Transaksi`}
          sub={`Netto hari ini: ${formatRupiah(stats.setoranHariIni)}`}
          icon={Clock}
        />
        <StatCard
          label="Penarikan Menunggu"
          value={`${formatNumber(stats.pengajuanMenunggu)} Pengajuan`}
          sub="Belum mengurangi saldo siswa"
          icon={Banknote}
        />
      </div>

      {/* 4 Interactive Recharts Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Perkembangan Tabungan Bulanan */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Perkembangan Tabungan Bulanan</h3>
            <p className="text-xs text-slate-500">Perbandingan Wajib, Reguler, dan Saldo Netto per bulan</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="bulan" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `${Math.round(v / 1000000)}jt`}
                />
                <Tooltip formatter={(val) => formatRupiah(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="netto" name="Saldo Netto" stroke="#0B1F3A" strokeWidth={2.5} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="reguler" name="Reguler" stroke="#1D4ED8" strokeWidth={2} />
                <Line type="monotone" dataKey="wajib" name="Wajib" stroke="#C89B3C" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Perbandingan Tabungan Wajib & Reguler */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Komposisi Tabungan Wajib vs Reguler</h3>
            <p className="text-xs text-slate-500">Proporsi seluruh kredit tabungan siswa aktif</p>
          </div>
          <div className="h-64 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.wajibVsReguler}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={90}
                  paddingAngle={2}
                >
                  {charts.wajibVsReguler.map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => formatRupiah(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Tabungan per Kelas */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Akumulasi Saldo per Kelas</h3>
            <p className="text-xs text-slate-500">Distribusi total saldo siswa dari Kelas 1A hingga 6B</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.perClass}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="kelasNama" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `${Math.round(v / 1000000)}jt`}
                />
                <Tooltip formatter={(val) => formatRupiah(Number(val))} />
                <Bar dataKey="saldo" name="Total Saldo" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Transaksi Sesi Pagi & Siang */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Perbandingan Sesi Pagi & Siang</h3>
            <p className="text-xs text-slate-500">Total nilai netto dan frekuensi transaksi berdasarkan sesi</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.bySession}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="sesi" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `${Math.round(v / 1000000)}jt`}
                />
                <Tooltip formatter={(val) => formatRupiah(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="totalSaldo" name="Total Saldo Netto" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            {charts.bySession.map((s) => (
              <div key={s.sesi}>
                Sesi <strong>{s.sesi}</strong>:{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {formatNumber(s.jumlahTransaksi)} transaksi
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Guru class student quick table */}
      {user.ROLE === 'GURU' && childSummaries.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Daftar Saldo Siswa Kelas Binaan</h3>
              <p className="text-xs text-slate-500">Hanya menampilkan siswa di kelas yang ditugaskan kepada Anda</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Siswa</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3 text-right">Wajib</th>
                  <th className="px-4 py-3 text-right">Reguler</th>
                  <th className="px-4 py-3 text-right">Potongan</th>
                  <th className="px-4 py-3 text-right">Saldo Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {childSummaries.map((s) => (
                  <tr key={s.SISWA_ID} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{s.NAMA_SISWA}</td>
                    <td className="px-4 py-2.5 text-slate-600">{s.KELAS_NAMA}</td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(s.TOTAL_WAJIB)}</td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(s.TOTAL_REGULER)}</td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular text-amber-700">
                      {formatRupiah(s.TOTAL_POTONGAN)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular font-bold text-[#0B1F3A]">
                      {formatRupiah(s.SALDO_AKHIR)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Transactions Table */}
      <RecentTransactionsTable transactions={recentTransactions} onPrint={setReceiptTx} />

      <ReceiptModal transaction={receiptTx} school={school} onClose={() => setReceiptTx(null)} />
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  icon: typeof Wallet;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-4 border ${
        highlight
          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
          : 'bg-white text-slate-900 border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={`text-xs font-medium ${highlight ? 'text-slate-300' : 'text-slate-500'}`}>
          {label}
        </div>
        <Icon className={`w-4 h-4 shrink-0 ${highlight ? 'text-[#E8C97A]' : 'text-[#1D4ED8]'}`} />
      </div>
      <div
        className={`mt-2 text-lg sm:text-xl font-extrabold font-mono num-tabular tracking-tight ${
          highlight ? 'text-white' : 'text-[#0B1F3A]'
        }`}
      >
        {value}
      </div>
      <div className={`mt-1 text-[11px] truncate ${highlight ? 'text-slate-300' : 'text-slate-500'}`}>
        {sub}
      </div>
    </div>
  );
}

function RecentTransactionsTable({
  transactions,
  onPrint,
}: {
  transactions: TransactionItem[];
  onPrint: (tx: TransactionItem) => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-[#0B1F3A]">Transaksi Terbaru</h3>
          <p className="text-xs text-slate-500">12 catatan transaksi aktif terakhir di database</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3">Tanggal</th>
              <th className="px-4 py-3">Siswa</th>
              <th className="px-4 py-3">Kelas</th>
              <th className="px-4 py-3 text-right">Wajib</th>
              <th className="px-4 py-3 text-right">Reguler</th>
              <th className="px-4 py-3 text-right">Potongan</th>
              <th className="px-4 py-3 text-right">Dampak Saldo</th>
              <th className="px-4 py-3">Sesi · Petugas</th>
              <th className="px-4 py-3 text-right">Bukti</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                  Belum ada transaksi tercatat.
                </td>
              </tr>
            ) : (
              transactions.map((tx) => (
                <tr key={tx.TRANSAKSI_ID} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 whitespace-nowrap font-mono num-tabular text-slate-700">
                    {formatDateId(tx.TANGGAL_TRANSAKSI)}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{tx.NAMA_SISWA}</td>
                  <td className="px-4 py-2.5 text-slate-600">{tx.KELAS_NAMA}</td>
                  <td className="px-4 py-2.5 text-right font-mono num-tabular">
                    {formatRupiah(tx.TABUNGAN_WAJIB)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono num-tabular">
                    {formatRupiah(tx.TABUNGAN_REGULER)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono num-tabular text-amber-700">
                    {tx.POTONGAN > 0 ? formatRupiah(tx.POTONGAN) : '-'}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono num-tabular font-bold ${
                      tx.SALDO_DAMPAK >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatRupiah(tx.SALDO_DAMPAK)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                    {tx.SESI} · {tx.PENGIMPUT_LABEL}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onPrint(tx)}
                      className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Cetak
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
