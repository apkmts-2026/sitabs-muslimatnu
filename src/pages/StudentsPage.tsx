import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  Edit3,
  Eye,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import type { ClassItem, PublicUser, StudentItem } from '../types/sitab';
import { exportRowsToExcel, formatDateId, formatRupiah } from '../utils/format';

interface StudentsPageProps {
  user: PublicUser;
}

interface StudentLedgerResponse {
  student: StudentItem;
  saldoAkhirTotal: number;
  ledger: Array<{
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
  }>;
}

export function StudentsPage({ user }: StudentsPageProps) {
  const isAdmin = user.ROLE === 'ADMIN';

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [kelasFilter, setKelasFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('AKTIF');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Add/Edit Student modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentItem | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formKelasId, setFormKelasId] = useState('');
  const [formNis, setFormNis] = useState('');
  const [formNisn, setFormNisn] = useState('');
  const [formAyah, setFormAyah] = useState('');
  const [formIbu, setFormIbu] = useState('');
  const [formHp, setFormHp] = useState('');
  const [formStatus, setFormStatus] = useState<'AKTIF' | 'NONAKTIF'>('AKTIF');
  const [saving, setSaving] = useState(false);

  // Ledger inspection modal
  const [ledgerModal, setLedgerModal] = useState<StudentLedgerResponse | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsRes, stdRes] = await Promise.all([
        apiRequest<{ classes: ClassItem[] }>('/api/classes'),
        apiRequest<{ students: StudentItem[] }>('/api/students', {
          query: { kelasId: kelasFilter, status: statusFilter, search },
        }),
      ]);
      setClasses(clsRes.classes);
      setStudents(stdRes.students);
    } finally {
      setLoading(false);
    }
  }, [kelasFilter, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAddModal = () => {
    setEditing(null);
    setFormNama('');
    setFormKelasId(classes[0]?.KELAS_ID || 'KLS-1A');
    setFormNis('');
    setFormNisn('');
    setFormAyah('');
    setFormIbu('');
    setFormHp('');
    setFormStatus('AKTIF');
    setModalOpen(true);
  };

  const openEditModal = (s: StudentItem) => {
    setEditing(s);
    setFormNama(s.NAMA_SISWA);
    setFormKelasId(s.KELAS_ID);
    setFormNis(s.NIS);
    setFormNisn(s.NISN);
    setFormAyah(s.NAMA_AYAH);
    setFormIbu(s.NAMA_IBU);
    setFormHp(s.NO_HP_ORANG_TUA);
    setFormStatus(s.STATUS);
    setModalOpen(true);
  };

  const handleSaveStudent = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editing) {
        await apiRequest(`/api/students/${editing.SISWA_ID}`, {
          method: 'PUT',
          body: {
            NAMA_SISWA: formNama,
            KELAS_ID: formKelasId,
            NIS: formNis,
            NISN: formNisn,
            NAMA_AYAH: formAyah,
            NAMA_IBU: formIbu,
            NO_HP_ORANG_TUA: formHp,
            STATUS: formStatus,
          },
        });
        setNotice(`Data siswa ${formNama.toUpperCase()} berhasil diperbarui.`);
      } else {
        await apiRequest('/api/students', {
          method: 'POST',
          body: {
            NAMA_SISWA: formNama,
            KELAS_ID: formKelasId,
            NIS: formNis,
            NISN: formNisn,
            NAMA_AYAH: formAyah,
            NAMA_IBU: formIbu,
            NO_HP_ORANG_TUA: formHp,
          },
        });
        setNotice(`Siswa baru ${formNama.toUpperCase()} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data siswa.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    exportRowsToExcel(
      'DATA_SISWA_SITAB_MI_MUSLIMAT_NU.xlsx',
      'DATA_SISWA',
      students.map((s) => ({
        SISWA_ID: s.SISWA_ID,
        NIS: s.NIS,
        NISN: s.NISN,
        NAMA_SISWA: s.NAMA_SISWA,
        KELAS: s.KELAS_NAMA,
        TOTAL_WAJIB: s.TOTAL_WAJIB,
        TOTAL_REGULER: s.TOTAL_REGULER,
        TOTAL_POTONGAN: s.TOTAL_POTONGAN,
        TOTAL_PENARIKAN: s.TOTAL_PENARIKAN,
        SALDO_AKHIR: s.SALDO_AKHIR,
        STATUS: s.STATUS,
      }))
    );
  };

  const handleImportExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const res = await apiRequest<{ created: number; skipped: number }>('/api/students/import', {
        method: 'POST',
        body: { students: rows },
      });
      setNotice(`Import selesai: ${res.created} siswa ditambahkan, ${res.skipped} dilewati.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file Excel siswa.');
    } finally {
      e.target.value = '';
    }
  };

  const openLedger = async (siswaId: string) => {
    try {
      const res = await apiRequest<StudentLedgerResponse>('/api/reports/individu', {
        query: { siswaId },
      });
      setLedgerModal(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat siswa.');
    }
  };

  const totalSaldoFiltered = students.reduce((acc, s) => acc + s.SALDO_AKHIR, 0);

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

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">Master Data Siswa & Saldo</h2>
            <p className="text-xs text-slate-500">
              {students.length} siswa ditampilkan · Total Saldo:{' '}
              <strong className="font-mono text-[#0B1F3A]">{formatRupiah(totalSaldoFiltered)}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
            {isAdmin && (
              <>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Import Excel
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleImportExcel}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Siswa
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa / NIS / ID..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={kelasFilter}
            onChange={(e) => setKelasFilter(e.target.value)}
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
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Semua Status</option>
            <option value="AKTIF">AKTIF</option>
            <option value="NONAKTIF">NONAKTIF</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Siswa</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3">NIS / NISN</th>
                <th className="px-4 py-3 text-right">Wajib</th>
                <th className="px-4 py-3 text-right">Reguler</th>
                <th className="px-4 py-3 text-right">Potongan</th>
                <th className="px-4 py-3 text-right">Saldo Akhir</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Memuat data siswa...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Data siswa tidak ditemukan.
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr key={s.SISWA_ID} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{s.NAMA_SISWA}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {s.SISWA_ID} · {s.JUMLAH_TRANSAKSI} transaksi
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-700">{s.KELAS_NAMA}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">
                      {s.NIS || '-'} {s.NISN ? `/ ${s.NISN}` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular">
                      {formatRupiah(s.TOTAL_WAJIB)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular">
                      {formatRupiah(s.TOTAL_REGULER)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular text-amber-700">
                      {s.TOTAL_POTONGAN > 0 ? formatRupiah(s.TOTAL_POTONGAN) : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono num-tabular font-bold text-[#0B1F3A]">
                      {formatRupiah(s.SALDO_AKHIR)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`font-semibold ${
                          s.STATUS === 'AKTIF' ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {s.STATUS}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => openLedger(s.SISWA_ID)}
                        className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Mutasi
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          className="inline-flex items-center gap-1 text-slate-700 hover:underline font-medium"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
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

      {/* Add/Edit Student Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                {editing ? 'Edit / Pindah Kelas / Nonaktifkan Siswa' : 'Tambah Siswa Baru'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Siswa</label>
                  <input
                    type="text"
                    required
                    value={formNama}
                    onChange={(e) => setFormNama(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
                  <select
                    value={formKelasId}
                    onChange={(e) => setFormKelasId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {classes.map((k) => (
                      <option key={k.KELAS_ID} value={k.KELAS_ID}>
                        Kelas {k.NAMA_KELAS}
                      </option>
                    ))}
                  </select>
                </div>
                {editing && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Status (Nonaktifkan tanpa hapus riwayat)
                    </label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as 'AKTIF' | 'NONAKTIF')}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="AKTIF">AKTIF</option>
                      <option value="NONAKTIF">NONAKTIF</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NIS (Opsional)</label>
                  <input
                    type="text"
                    value={formNis}
                    onChange={(e) => setFormNis(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NISN (Opsional)</label>
                  <input
                    type="text"
                    value={formNisn}
                    onChange={(e) => setFormNisn(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Ayah</label>
                  <input
                    type="text"
                    value={formAyah}
                    onChange={(e) => setFormAyah(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Ibu</label>
                  <input
                    type="text"
                    value={formIbu}
                    onChange={(e) => setFormIbu(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">No. HP Orang Tua</label>
                  <input
                    type="text"
                    value={formHp}
                    onChange={(e) => setFormHp(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Data Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Mutasi / Ledger Modal */}
      {ledgerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">
                  Buku Mutasi Tabungan: {ledgerModal.student.NAMA_SISWA}
                </h3>
                <p className="text-xs text-slate-500">
                  Kelas {ledgerModal.student.KELAS_NAMA} · Saldo Akhir:{' '}
                  <strong className="font-mono text-[#1D4ED8]">
                    {formatRupiah(ledgerModal.saldoAkhirTotal)}
                  </strong>
                </p>
              </div>
              <button type="button" onClick={() => setLedgerModal(null)} className="text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">Tanggal</th>
                    <th className="px-4 py-2.5">Jenis</th>
                    <th className="px-4 py-2.5 text-right">Wajib</th>
                    <th className="px-4 py-2.5 text-right">Reguler</th>
                    <th className="px-4 py-2.5 text-right">Potongan/Tarik</th>
                    <th className="px-4 py-2.5 text-right">Saldo Berjalan</th>
                    <th className="px-4 py-2.5">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerModal.ledger.map((row) => (
                    <tr key={row.transaksiId}>
                      <td className="px-4 py-2 font-mono num-tabular whitespace-nowrap">
                        {formatDateId(row.tanggal)}
                      </td>
                      <td className="px-4 py-2 font-medium">{row.jenis}</td>
                      <td className="px-4 py-2 text-right font-mono num-tabular">
                        {formatRupiah(row.wajib)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono num-tabular">
                        {formatRupiah(row.reguler)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono num-tabular text-red-700">
                        {row.potongan + row.penarikan > 0
                          ? formatRupiah(row.potongan + row.penarikan)
                          : '-'}
                      </td>
                      <td className="px-4 py-2 text-right font-mono num-tabular font-bold text-[#0B1F3A]">
                        {formatRupiah(row.saldoBerjalan)}
                      </td>
                      <td className="px-4 py-2 text-slate-600">{row.keterangan || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
