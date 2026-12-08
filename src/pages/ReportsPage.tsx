import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { ClassItem, PublicUser, SchoolInfo, StudentItem } from '../types/sitab';
import {
  exportRowsToExcel,
  exportTableToPdf,
  formatDateId,
  formatNumber,
  formatRupiah,
} from '../utils/format';

type ReportTab = 'harian' | 'urut' | 'bulanan' | 'siswa-bulanan' | 'individu';

interface ReportsPageProps {
  user: PublicUser;
  school: SchoolInfo;
}

const REPORT_TABS: Array<{ key: ReportTab; label: string }> = [
  { key: 'harian', label: 'A. Rekapan Harian' },
  { key: 'urut', label: 'B. Data Urut Tgl Nabung' },
  { key: 'bulanan', label: 'C. Rekapan Bulanan (Okt-Jun)' },
  { key: 'siswa-bulanan', label: 'D. Rekapan Siswa Bulanan' },
  { key: 'individu', label: 'E. Laporan Individu Siswa' },
];

export function ReportsPage({ user, school }: ReportsPageProps) {
  const [tab, setTab] = useState<ReportTab>(user.ROLE === 'ORANG_TUA' ? 'individu' : 'harian');
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);

  // Filters
  const [kelasId, setKelasId] = useState('');
  const [siswaId, setSiswaId] = useState('');
  const [month, setMonth] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [reportData, setReportData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      apiRequest<{ classes: ClassItem[] }>('/api/classes'),
      apiRequest<{ students: StudentItem[] }>('/api/students'),
    ]).then(([clsRes, stdRes]) => {
      setClasses(clsRes.classes);
      setStudents(stdRes.students);
      if (stdRes.students.length > 0) {
        setSiswaId((prev) => prev || stdRes.students[0].SISWA_ID);
      }
    });
  }, []);

  const loadReport = useCallback(async () => {
    if (tab === 'individu' && !siswaId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<Record<string, unknown>>(`/api/reports/${tab}`, {
        query: {
          kelasId: tab === 'individu' ? undefined : kelasId,
          siswaId: tab === 'individu' ? siswaId : undefined,
          month,
          dateFrom,
          dateTo,
        },
      });
      setReportData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan.');
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [tab, kelasId, siswaId, month, dateFrom, dateTo]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportExcel = () => {
    if (!reportData) return;
    if (tab === 'harian') {
      const rows = (reportData.rows as Array<Record<string, string | number>>) || [];
      exportRowsToExcel('REKAPAN_HARIAN_SITAB.xlsx', 'REKAPAN HARIAN', rows);
    } else if (tab === 'urut') {
      const rows = (reportData.rows as Array<Record<string, string | number>>) || [];
      exportRowsToExcel('DATA_URUT_TGL_NABUNG_SITAB.xlsx', 'URUT TGL NABUNG', rows);
    } else if (tab === 'bulanan') {
      const rows = (reportData.rows as Array<Record<string, string | number>>) || [];
      exportRowsToExcel('REKAPAN_BULANAN_SITAB.xlsx', 'REKAPAN BULANAN', rows);
    } else if (tab === 'siswa-bulanan') {
      const rows =
        ((reportData.rows as Array<{
          namaSiswa: string;
          kelasNama: string;
          wajib: number;
          reguler: number;
          potongan: number;
          penarikan: number;
          saldoPeriode: number;
          saldoKumulatif: number;
        }>) || []).map((r) => ({
          NAMA_SISWA: r.namaSiswa,
          KELAS: r.kelasNama,
          WAJIB: r.wajib,
          REGULER: r.reguler,
          POTONGAN: r.potongan,
          PENARIKAN: r.penarikan,
          SALDO_PERIODE: r.saldoPeriode,
          SALDO_KUMULATIF: r.saldoKumulatif,
        }));
      exportRowsToExcel('REKAPAN_SISWA_BULANAN_SITAB.xlsx', 'SISWA BULANAN', rows);
    } else if (tab === 'individu') {
      const ledger = (reportData.ledger as Array<Record<string, string | number>>) || [];
      const student = reportData.student as { NAMA_SISWA?: string } | undefined;
      exportRowsToExcel(
        `LAPORAN_INDIVIDU_${(student?.NAMA_SISWA || 'SISWA').replace(/\s+/g, '_')}.xlsx`,
        'BUKU TABUNGAN',
        ledger
      );
    }
  };

  const handleExportPdf = () => {
    if (!reportData) return;
    const sub = `Tahun Pelajaran ${school.tahunPelajaran} · Dicetak melalui SITAB`;

    if (tab === 'harian') {
      const rows = (reportData.rows as Array<{
        tanggal: string;
        jumlahTransaksi: number;
        wajib: number;
        reguler: number;
        potongan: number;
        penarikan: number;
        saldoNetto: number;
      }>) || [];
      const totals = reportData.totals as { saldoNetto: number; wajib: number; reguler: number };
      exportTableToPdf({
        filename: 'REKAPAN_HARIAN_SITAB.pdf',
        title: 'Rekapan Harian Tabungan Siswa',
        subtitle: sub,
        schoolName: school.namaSekolah,
        head: ['Tanggal', 'Jml Trx', 'Wajib', 'Reguler', 'Potongan', 'Penarikan', 'Saldo Netto'],
        body: rows.map((r) => [
          formatDateId(r.tanggal),
          r.jumlahTransaksi,
          formatRupiah(r.wajib),
          formatRupiah(r.reguler),
          formatRupiah(r.potongan),
          formatRupiah(r.penarikan),
          formatRupiah(r.saldoNetto),
        ]),
        footerSummary: [
          `Total Wajib: ${formatRupiah(totals?.wajib)} | Total Reguler: ${formatRupiah(totals?.reguler)} | Saldo Netto: ${formatRupiah(totals?.saldoNetto)}`,
        ],
        landscape: true,
      });
    } else if (tab === 'urut') {
      const rows = (reportData.rows as Array<{
        tanggal: string;
        namaSiswa: string;
        kelasNama: string;
        wajib: number;
        reguler: number;
        potongan: number;
        saldoDampak: number;
        sesi: string;
      }>) || [];
      exportTableToPdf({
        filename: 'DATA_URUT_TGL_NABUNG_SITAB.pdf',
        title: 'Data Transaksi Urut Tanggal Menabung',
        subtitle: sub,
        schoolName: school.namaSekolah,
        head: ['Tanggal', 'Nama Siswa', 'Kelas', 'Wajib', 'Reguler', 'Potongan', 'Dampak', 'Sesi'],
        body: rows.slice(0, 500).map((r) => [
          formatDateId(r.tanggal),
          r.namaSiswa,
          r.kelasNama,
          formatRupiah(r.wajib),
          formatRupiah(r.reguler),
          formatRupiah(r.potongan),
          formatRupiah(r.saldoDampak),
          r.sesi,
        ]),
        landscape: true,
      });
    } else if (tab === 'bulanan') {
      const rows = (reportData.rows as Array<{
        label: string;
        wajib: number;
        reguler: number;
        potongan: number;
        penarikan: number;
        pagiNetto: number;
        siangNetto: number;
        saldoNetto: number;
      }>) || [];
      exportTableToPdf({
        filename: 'REKAPAN_BULANAN_SITAB.pdf',
        title: 'Rekapan Bulanan Tabungan Siswa (Oktober - Juni)',
        subtitle: sub,
        schoolName: school.namaSekolah,
        head: ['Bulan', 'Wajib', 'Reguler', 'Potongan', 'Penarikan', 'Sesi Pagi', 'Sesi Siang', 'Netto'],
        body: rows.map((r) => [
          r.label,
          formatRupiah(r.wajib),
          formatRupiah(r.reguler),
          formatRupiah(r.potongan),
          formatRupiah(r.penarikan),
          formatRupiah(r.pagiNetto),
          formatRupiah(r.siangNetto),
          formatRupiah(r.saldoNetto),
        ]),
        landscape: true,
      });
    } else if (tab === 'siswa-bulanan') {
      const rows = (reportData.rows as Array<{
        namaSiswa: string;
        kelasNama: string;
        wajib: number;
        reguler: number;
        potongan: number;
        penarikan: number;
        saldoKumulatif: number;
      }>) || [];
      exportTableToPdf({
        filename: 'REKAPAN_SISWA_BULANAN_SITAB.pdf',
        title: 'Rekapan Tabungan per Siswa',
        subtitle: sub,
        schoolName: school.namaSekolah,
        head: ['Nama Siswa', 'Kelas', 'Wajib', 'Reguler', 'Potongan', 'Penarikan', 'Saldo Akhir'],
        body: rows.map((r) => [
          r.namaSiswa,
          r.kelasNama,
          formatRupiah(r.wajib),
          formatRupiah(r.reguler),
          formatRupiah(r.potongan),
          formatRupiah(r.penarikan),
          formatRupiah(r.saldoKumulatif),
        ]),
        landscape: true,
      });
    } else if (tab === 'individu') {
      const student = reportData.student as { NAMA_SISWA: string; KELAS_NAMA: string };
      const ledger = (reportData.ledger as Array<{
        tanggal: string;
        jenis: string;
        wajib: number;
        reguler: number;
        potongan: number;
        penarikan: number;
        saldoBerjalan: number;
        keterangan: string;
      }>) || [];
      exportTableToPdf({
        filename: `BUKU_TABUNGAN_${student.NAMA_SISWA.replace(/\s+/g, '_')}.pdf`,
        title: `Laporan Buku Tabungan: ${student.NAMA_SISWA} (Kelas ${student.KELAS_NAMA})`,
        subtitle: sub,
        schoolName: school.namaSekolah,
        head: ['Tanggal', 'Jenis', 'Wajib', 'Reguler', 'Potongan', 'Penarikan', 'Saldo Berjalan', 'Ket.'],
        body: ledger.map((r) => [
          formatDateId(r.tanggal),
          r.jenis,
          formatRupiah(r.wajib),
          formatRupiah(r.reguler),
          formatRupiah(r.potongan),
          formatRupiah(r.penarikan),
          formatRupiah(r.saldoBerjalan),
          r.keterangan || '-',
        ]),
        footerSummary: [`Saldo Akhir Total: ${formatRupiah(Number(reportData.saldoAkhirTotal || 0))}`],
        landscape: true,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Report Type Selector + Export Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {REPORT_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  tab === t.key
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!reportData}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!reportData}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
          {tab === 'individu' ? (
            <select
              value={siswaId}
              onChange={(e) => setSiswaId(e.target.value)}
              className="sm:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Pilih Siswa --</option>
              {students.map((s) => (
                <option key={s.SISWA_ID} value={s.SISWA_ID}>
                  Kelas {s.KELAS_NAMA} · {s.NAMA_SISWA} ({formatRupiah(s.SALDO_AKHIR)})
                </option>
              ))}
            </select>
          ) : (
            <select
              value={kelasId}
              onChange={(e) => setKelasId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Semua Kelas</option>
              {classes.map((k) => (
                <option key={k.KELAS_ID} value={k.KELAS_ID}>
                  Kelas {k.NAMA_KELAS}
                </option>
              ))}
            </select>
          )}

          {tab !== 'bulanan' && (
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Semua Bulan</option>
              <option value="10">Oktober</option>
              <option value="11">November</option>
              <option value="12">Desember</option>
              <option value="01">Januari</option>
              <option value="02">Februari</option>
              <option value="03">Maret</option>
              <option value="04">April</option>
              <option value="05">Mei</option>
              <option value="06">Juni</option>
            </select>
          )}

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            aria-label="Dari tanggal"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            aria-label="Sampai tanggal"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Printable Report Surface */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {school.logoUrl && (
              <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                <img
                  src={school.logoUrl}
                  alt={`Logo ${school.namaSekolah}`}
                  className="w-full h-full object-contain"
                />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide truncate">
                {school.namaSekolah} · Tahun Pelajaran {school.tahunPelajaran}
              </div>
              <h3 className="text-base font-bold text-[#0B1F3A]">
                {REPORT_TABS.find((t) => t.key === tab)?.label}
              </h3>
            </div>
          </div>
          <div className="text-right text-[11px] text-slate-500 shrink-0">
            Zona Waktu: Asia/Jakarta (WIB)
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Menghitung laporan dari database...</div>
        ) : !reportData ? (
          <div className="p-8 text-center text-xs text-slate-500">Pilih parameter laporan.</div>
        ) : tab === 'harian' ? (
          <DailyReportView data={reportData} />
        ) : tab === 'urut' ? (
          <SortedDateReportView data={reportData} />
        ) : tab === 'bulanan' ? (
          <MonthlyReportView data={reportData} />
        ) : tab === 'siswa-bulanan' ? (
          <StudentMonthlyReportView data={reportData} />
        ) : (
          <IndividualReportView data={reportData} />
        )}
      </div>
    </div>
  );
}

function DailyReportView({ data }: { data: Record<string, unknown> }) {
  const rows = (data.rows as Array<{
    tanggal: string;
    jumlahTransaksi: number;
    pagiTotal: number;
    siangTotal: number;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    saldoNetto: number;
  }>) || [];
  const totals = data.totals as {
    jumlahTransaksi: number;
    pagiTotal: number;
    siangTotal: number;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    saldoNetto: number;
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs text-left">
        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
          <tr>
            <th className="px-4 py-3">Tanggal</th>
            <th className="px-4 py-3 text-right">Jml Trx</th>
            <th className="px-4 py-3 text-right">Wajib</th>
            <th className="px-4 py-3 text-right">Reguler</th>
            <th className="px-4 py-3 text-right">Potongan</th>
            <th className="px-4 py-3 text-right">Penarikan</th>
            <th className="px-4 py-3 text-right">Sesi Pagi</th>
            <th className="px-4 py-3 text-right">Sesi Siang</th>
            <th className="px-4 py-3 text-right">Saldo Netto</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.tanggal} className="hover:bg-slate-50">
              <td className="px-4 py-2.5 font-mono num-tabular font-semibold">{formatDateId(r.tanggal)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatNumber(r.jumlahTransaksi)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.wajib)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.reguler)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular text-amber-700">{formatRupiah(r.potongan)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular text-red-700">{formatRupiah(r.penarikan)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.pagiTotal)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.siangTotal)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular font-bold text-[#0B1F3A]">{formatRupiah(r.saldoNetto)}</td>
            </tr>
          ))}
        </tbody>
        {totals && (
          <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B1F3A]">
            <tr>
              <td className="px-4 py-3">TOTAL KESELURUHAN</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatNumber(totals.jumlahTransaksi)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.wajib)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.reguler)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.potongan)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.penarikan)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.pagiTotal)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.siangTotal)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.saldoNetto)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function SortedDateReportView({ data }: { data: Record<string, unknown> }) {
  const rows = (data.rows as Array<{
    transaksiId: string;
    tanggal: string;
    namaSiswa: string;
    kelasNama: string;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    saldoDampak: number;
    keterangan: string;
    pengimput: string;
    sesi: string;
  }>) || [];
  const totals = data.totals as { count: number; wajib: number; reguler: number; potongan: number; saldoDampak: number };

  return (
    <div className="overflow-x-auto">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex flex-wrap justify-between gap-2">
        <span>Menampilkan {Math.min(rows.length, 250)} dari {formatNumber(rows.length)} baris (Export Excel memuat seluruh baris)</span>
        <span className="font-mono font-bold text-[#0B1F3A]">Total Netto: {formatRupiah(totals?.saldoDampak)}</span>
      </div>
      <table className="w-full text-xs text-left">
        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
          <tr>
            <th className="px-4 py-3">Tgl Menabung</th>
            <th className="px-4 py-3">Siswa</th>
            <th className="px-4 py-3">Kelas</th>
            <th className="px-4 py-3 text-right">Wajib</th>
            <th className="px-4 py-3 text-right">Reguler</th>
            <th className="px-4 py-3 text-right">Potongan</th>
            <th className="px-4 py-3 text-right">Dampak</th>
            <th className="px-4 py-3">Sesi · Petugas</th>
            <th className="px-4 py-3">Keterangan</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.slice(0, 250).map((r) => (
            <tr key={r.transaksiId} className="hover:bg-slate-50">
              <td className="px-4 py-2 font-mono num-tabular whitespace-nowrap">{formatDateId(r.tanggal)}</td>
              <td className="px-4 py-2 font-semibold text-slate-900">{r.namaSiswa}</td>
              <td className="px-4 py-2">{r.kelasNama}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular">{formatRupiah(r.wajib)}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular">{formatRupiah(r.reguler)}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular text-amber-700">
                {r.potongan > 0 ? formatRupiah(r.potongan) : '-'}
              </td>
              <td className="px-4 py-2 text-right font-mono num-tabular font-bold">{formatRupiah(r.saldoDampak)}</td>
              <td className="px-4 py-2 text-slate-600 whitespace-nowrap">{r.sesi} · {r.pengimput}</td>
              <td className="px-4 py-2 text-slate-600">{r.keterangan || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MonthlyReportView({ data }: { data: Record<string, unknown> }) {
  const rows = (data.rows as Array<{
    monthKey: string;
    label: string;
    jumlahTransaksi: number;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    pagiNetto: number;
    siangNetto: number;
    saldoNetto: number;
  }>) || [];
  const totals = data.totals as {
    jumlahTransaksi: number;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    pagiNetto: number;
    siangNetto: number;
    saldoNetto: number;
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs text-left">
        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
          <tr>
            <th className="px-4 py-3">Bulan</th>
            <th className="px-4 py-3 text-right">Jml Trx</th>
            <th className="px-4 py-3 text-right">Tab. Wajib</th>
            <th className="px-4 py-3 text-right">Tab. Reguler</th>
            <th className="px-4 py-3 text-right">Potongan</th>
            <th className="px-4 py-3 text-right">Penarikan</th>
            <th className="px-4 py-3 text-right">Sesi Pagi</th>
            <th className="px-4 py-3 text-right">Sesi Siang</th>
            <th className="px-4 py-3 text-right">Saldo Netto</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.monthKey} className="hover:bg-slate-50">
              <td className="px-4 py-2.5 font-semibold text-[#0B1F3A]">{r.label}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatNumber(r.jumlahTransaksi)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.wajib)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.reguler)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular text-amber-700">{formatRupiah(r.potongan)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular text-red-700">{formatRupiah(r.penarikan)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.pagiNetto)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular">{formatRupiah(r.siangNetto)}</td>
              <td className="px-4 py-2.5 text-right font-mono num-tabular font-bold text-[#0B1F3A]">{formatRupiah(r.saldoNetto)}</td>
            </tr>
          ))}
        </tbody>
        {totals && (
          <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B1F3A]">
            <tr>
              <td className="px-4 py-3">TOTAL TAHUNAN</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatNumber(totals.jumlahTransaksi)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.wajib)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.reguler)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.potongan)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.penarikan)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.pagiNetto)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.siangNetto)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.saldoNetto)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function StudentMonthlyReportView({ data }: { data: Record<string, unknown> }) {
  const rows = (data.rows as Array<{
    siswaId: string;
    namaSiswa: string;
    kelasNama: string;
    jumlahTransaksi: number;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    saldoPeriode: number;
    saldoKumulatif: number;
  }>) || [];
  const totals = data.totals as {
    jumlahSiswa: number;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    saldoPeriode: number;
    saldoKumulatif: number;
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs text-left">
        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
          <tr>
            <th className="px-4 py-3">Nama Siswa</th>
            <th className="px-4 py-3">Kelas</th>
            <th className="px-4 py-3 text-right">Trx</th>
            <th className="px-4 py-3 text-right">Wajib</th>
            <th className="px-4 py-3 text-right">Reguler</th>
            <th className="px-4 py-3 text-right">Potongan</th>
            <th className="px-4 py-3 text-right">Penarikan</th>
            <th className="px-4 py-3 text-right">Saldo Periode</th>
            <th className="px-4 py-3 text-right">Saldo Akhir</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.siswaId} className="hover:bg-slate-50">
              <td className="px-4 py-2 font-semibold text-slate-900">{r.namaSiswa}</td>
              <td className="px-4 py-2">{r.kelasNama}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular">{r.jumlahTransaksi}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular">{formatRupiah(r.wajib)}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular">{formatRupiah(r.reguler)}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular text-amber-700">{formatRupiah(r.potongan)}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular text-red-700">{formatRupiah(r.penarikan)}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular">{formatRupiah(r.saldoPeriode)}</td>
              <td className="px-4 py-2 text-right font-mono num-tabular font-bold text-[#0B1F3A]">{formatRupiah(r.saldoKumulatif)}</td>
            </tr>
          ))}
        </tbody>
        {totals && (
          <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B1F3A]">
            <tr>
              <td colSpan={3} className="px-4 py-3">TOTAL ({totals.jumlahSiswa} SISWA)</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.wajib)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.reguler)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.potongan)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.penarikan)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.saldoPeriode)}</td>
              <td className="px-4 py-3 text-right font-mono num-tabular">{formatRupiah(totals.saldoKumulatif)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function IndividualReportView({ data }: { data: Record<string, unknown> }) {
  const student = data.student as { NAMA_SISWA: string; KELAS_NAMA: string; NIS: string };
  const summary = data.summary as {
    totalWajib: number;
    totalReguler: number;
    totalPotongan: number;
    totalPenarikan: number;
    saldoPeriode: number;
  };
  const saldoAkhirTotal = Number(data.saldoAkhirTotal || 0);
  const ledger = (data.ledger as Array<{
    transaksiId: string;
    tanggal: string;
    jenis: string;
    wajib: number;
    reguler: number;
    potongan: number;
    penarikan: number;
    saldoDampak: number;
    saldoBerjalan: number;
    keterangan: string;
    sesi: string;
  }>) || [];

  return (
    <div>
      <div className="p-5 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
        <div>
          <div className="text-slate-500">Nama Siswa</div>
          <div className="font-bold text-[#0B1F3A] mt-0.5">{student?.NAMA_SISWA}</div>
          <div className="text-slate-500">Kelas {student?.KELAS_NAMA}</div>
        </div>
        <div>
          <div className="text-slate-500">Total Wajib</div>
          <div className="font-mono num-tabular font-bold text-slate-900 mt-0.5">
            {formatRupiah(summary?.totalWajib)}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Total Reguler</div>
          <div className="font-mono num-tabular font-bold text-slate-900 mt-0.5">
            {formatRupiah(summary?.totalReguler)}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Potongan + Penarikan</div>
          <div className="font-mono num-tabular font-bold text-red-700 mt-0.5">
            {formatRupiah((summary?.totalPotongan || 0) + (summary?.totalPenarikan || 0))}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Saldo Akhir Total</div>
          <div className="font-mono num-tabular text-base font-extrabold text-[#1D4ED8] mt-0.5">
            {formatRupiah(saldoAkhirTotal)}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3">Tanggal</th>
              <th className="px-4 py-3">Jenis</th>
              <th className="px-4 py-3 text-right">Wajib</th>
              <th className="px-4 py-3 text-right">Reguler</th>
              <th className="px-4 py-3 text-right">Potongan</th>
              <th className="px-4 py-3 text-right">Penarikan</th>
              <th className="px-4 py-3 text-right">Saldo Berjalan</th>
              <th className="px-4 py-3">Keterangan · Sesi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {ledger.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  Tidak ada mutasi transaksi pada periode ini.
                </td>
              </tr>
            ) : (
              ledger.map((row) => (
                <tr key={row.transaksiId} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-mono num-tabular whitespace-nowrap">
                    {formatDateId(row.tanggal)}
                  </td>
                  <td className="px-4 py-2 font-medium">{row.jenis}</td>
                  <td className="px-4 py-2 text-right font-mono num-tabular">{formatRupiah(row.wajib)}</td>
                  <td className="px-4 py-2 text-right font-mono num-tabular">{formatRupiah(row.reguler)}</td>
                  <td className="px-4 py-2 text-right font-mono num-tabular text-amber-700">
                    {row.potongan > 0 ? formatRupiah(row.potongan) : '-'}
                  </td>
                  <td className="px-4 py-2 text-right font-mono num-tabular text-red-700">
                    {row.penarikan > 0 ? formatRupiah(row.penarikan) : '-'}
                  </td>
                  <td className="px-4 py-2 text-right font-mono num-tabular font-bold text-[#0B1F3A]">
                    {formatRupiah(row.saldoBerjalan)}
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    {row.keterangan || '-'} · {row.sesi}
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
