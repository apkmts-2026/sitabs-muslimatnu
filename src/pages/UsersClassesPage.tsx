import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, KeyRound, Plus, UserPlus, X } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { ClassItem, PublicUser, StudentItem, UserRole } from '../types/sitab';
import { formatDateTimeId, formatRupiah, roleLabel } from '../utils/format';

export function UsersClassesPage() {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [activeTab, setActiveTab] = useState<'users' | 'classes'>('users');

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [uUsername, setUUsername] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uNama, setUNama] = useState('');
  const [uRole, setURole] = useState<UserRole>('PETUGAS');
  const [uEmail, setUEmail] = useState('');
  const [uHp, setUHp] = useState('');
  const [uClassId, setUClassId] = useState('');
  const [uChildren, setUChildren] = useState<string[]>([]);
  const [childSearch, setChildSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit / Reset password / Parent Children modal
  const [editUser, setEditUser] = useState<PublicUser | null>(null);
  const [editResetPw, setEditResetPw] = useState('');
  const [editStatus, setEditStatus] = useState<'AKTIF' | 'NONAKTIF'>('AKTIF');
  const [editChildren, setEditChildren] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    const [uRes, cRes, sRes] = await Promise.all([
      apiRequest<{ users: PublicUser[] }>('/api/users'),
      apiRequest<{ classes: ClassItem[] }>('/api/classes'),
      apiRequest<{ students: StudentItem[] }>('/api/students'),
    ]);
    setUsers(uRes.users);
    setClasses(cRes.classes);
    setStudents(sRes.students);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const teachers = users.filter((u) => u.ROLE === 'GURU' && u.STATUS === 'AKTIF');

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: {
          USERNAME: uUsername.trim(),
          PASSWORD: uPassword,
          NAMA_LENGKAP: uNama.trim(),
          ROLE: uRole,
          EMAIL: uEmail.trim(),
          NO_HP: uHp.trim(),
          ASSIGNED_CLASS_ID: uRole === 'GURU' ? uClassId : undefined,
          LINKED_STUDENT_IDS: uRole === 'ORANG_TUA' ? uChildren : undefined,
          MUST_CHANGE_PASSWORD: uRole === 'ORANG_TUA',
        },
      });
      setNotice(
        `Akun ${uUsername.toLowerCase()} (${roleLabel(uRole)}) berhasil dibuat.${
          uRole === 'ORANG_TUA' ? ' Orang tua wajib mengganti password saat login pertama.' : ''
        }`
      );
      setCreateOpen(false);
      setUUsername('');
      setUPassword('');
      setUNama('');
      setUEmail('');
      setUHp('');
      setUChildren([]);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun pengguna.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/users/${editUser.USER_ID}`, {
        method: 'PUT',
        body: {
          STATUS: editStatus,
          RESET_PASSWORD: editResetPw.trim() || undefined,
          LINKED_STUDENT_IDS: editUser.ROLE === 'ORANG_TUA' ? editChildren : undefined,
        },
      });
      setNotice(`Akun @${editUser.USERNAME} berhasil diperbarui.`);
      setEditUser(null);
      setEditResetPw('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui akun.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignWaliKelas = async (kelasId: string, waliKelasId: string) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/classes/${kelasId}`, {
        method: 'PUT',
        body: { WALI_KELAS_ID: waliKelasId },
      });
      setNotice('Wali kelas berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menetapkan wali kelas.');
    }
  };

  const toggleChildInList = (list: string[], setList: (v: string[]) => void, sid: string) => {
    setList(list.includes(sid) ? list.filter((x) => x !== sid) : [...list, sid]);
  };

  const filteredStudentsForPick = students.filter((s) =>
    childSearch.trim()
      ? `${s.NAMA_SISWA} ${s.KELAS_NAMA}`.toLowerCase().includes(childSearch.trim().toLowerCase())
      : true
  );

  return (
    <div className="space-y-5">
      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg border ${
              activeTab === 'users'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Manajemen Pengguna & Orang Tua ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('classes')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg border ${
              activeTab === 'classes'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Data Kelas & Wali Kelas ({classes.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
        >
          <UserPlus className="w-3.5 h-3.5" />
          Buat Akun Baru
        </button>
      </div>

      {activeTab === 'users' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Nama & Username</th>
                  <th className="px-4 py-3">Peran</th>
                  <th className="px-4 py-3">Relasi Kelas / Anak</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Login Terakhir</th>
                  <th className="px-4 py-3 text-right">Kelola</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.USER_ID} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{u.NAMA_LENGKAP}</div>
                      <div className="text-[11px] font-mono text-slate-500">@{u.USERNAME}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A]">{roleLabel(u.ROLE)}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {u.ROLE === 'GURU' && (
                        <span>
                          Kelas:{' '}
                          {u.ASSIGNED_CLASS_IDS && u.ASSIGNED_CLASS_IDS.length > 0
                            ? u.ASSIGNED_CLASS_IDS.map(
                                (cid) => classes.find((k) => k.KELAS_ID === cid)?.NAMA_KELAS || cid
                              ).join(', ')
                            : 'Belum ditugaskan'}
                        </span>
                      )}
                      {u.ROLE === 'ORANG_TUA' && (
                        <span>
                          {u.LINKED_STUDENT_IDS && u.LINKED_STUDENT_IDS.length > 0
                            ? `${u.LINKED_STUDENT_IDS.length} anak terhubung`
                            : 'Belum ada anak terhubung'}
                        </span>
                      )}
                      {(u.ROLE === 'ADMIN' || u.ROLE === 'PETUGAS') && <span>Seluruh kelas</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          u.STATUS === 'AKTIF' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {u.STATUS}
                      </span>
                      {u.MUST_CHANGE_PASSWORD && (
                        <div className="text-[10px] text-amber-700">Wajib ganti password</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {u.TERAKHIR_LOGIN ? formatDateTimeId(u.TERAKHIR_LOGIN) : 'Belum pernah'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditUser(u);
                          setEditStatus(u.STATUS);
                          setEditResetPw('');
                          setEditChildren(u.LINKED_STUDENT_IDS || []);
                        }}
                        className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Kelola / Reset
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Tingkat</th>
                  <th className="px-4 py-3 text-right">Siswa Aktif</th>
                  <th className="px-4 py-3 text-right">Total Saldo Kelas</th>
                  <th className="px-4 py-3">Wali Kelas (Hak Akses Guru)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classes.map((k) => (
                  <tr key={k.KELAS_ID} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-[#0B1F3A]">Kelas {k.NAMA_KELAS}</td>
                    <td className="px-4 py-3 text-slate-600">Tingkat {k.TINGKAT}</td>
                    <td className="px-4 py-3 text-right font-mono num-tabular">{k.JUMLAH_SISWA || 0}</td>
                    <td className="px-4 py-3 text-right font-mono num-tabular font-bold text-[#1D4ED8]">
                      {formatRupiah(k.TOTAL_SALDO)}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={k.WALI_KELAS_ID || ''}
                        onChange={(e) => handleAssignWaliKelas(k.KELAS_ID, e.target.value)}
                        className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white min-w-[200px]"
                      >
                        <option value="">-- Belum Ada Wali Kelas --</option>
                        {teachers.map((g) => (
                          <option key={g.USER_ID} value={g.USER_ID}>
                            {g.NAMA_LENGKAP} (@{g.USERNAME})
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <Plus className="w-4 h-4" />
                Buat Akun Pengguna SITAB
              </h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="PETUGAS">Petugas Tabungan</option>
                    <option value="GURU">Guru / Wali Kelas</option>
                    <option value="ORANG_TUA">Orang Tua (Multi-Anak)</option>
                    <option value="ADMIN">Administrator</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    placeholder="huruf kecil tanpa spasi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={uNama}
                  onChange={(e) => setUNama(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password Awal (min. 6)
                  </label>
                  <input
                    type="password"
                    required
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email / No. HP</label>
                  <input
                    type="text"
                    value={uRole === 'ORANG_TUA' ? uHp : uEmail}
                    onChange={(e) =>
                      uRole === 'ORANG_TUA' ? setUHp(e.target.value) : setUEmail(e.target.value)
                    }
                    placeholder={uRole === 'ORANG_TUA' ? '08xxxxxxxxxx' : 'email@sekolah.id'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {uRole === 'GURU' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tugaskan ke Kelas
                  </label>
                  <select
                    value={uClassId}
                    onChange={(e) => setUClassId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Pilih Kelas Binaan --</option>
                    {classes.map((k) => (
                      <option key={k.KELAS_ID} value={k.KELAS_ID}>
                        Kelas {k.NAMA_KELAS}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {uRole === 'ORANG_TUA' && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-700">
                    Hubungkan Siswa (Mendukung Lebih Dari 1 Anak · Terpilih: {uChildren.length})
                  </div>
                  <input
                    type="text"
                    value={childSearch}
                    onChange={(e) => setChildSearch(e.target.value)}
                    placeholder="Cari nama anak..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {filteredStudentsForPick.slice(0, 60).map((s) => (
                      <label
                        key={s.SISWA_ID}
                        className="flex items-center gap-2.5 px-3 py-1.5 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={uChildren.includes(s.SISWA_ID)}
                          onChange={() => toggleChildInList(uChildren, setUChildren, s.SISWA_ID)}
                        />
                        <span className="font-medium text-slate-800">{s.NAMA_SISWA}</span>
                        <span className="text-slate-400 ml-auto">Kelas {s.KELAS_NAMA}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                >
                  {saving ? 'Menyimpan...' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit / Reset Password / Parent-Child Modal */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                Kelola Akun: {editUser.NAMA_LENGKAP} (@{editUser.USERNAME})
              </h3>
              <button type="button" onClick={() => setEditUser(null)} className="text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateUser} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status Akun</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'AKTIF' | 'NONAKTIF')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="AKTIF">AKTIF</option>
                  <option value="NONAKTIF">NONAKTIF</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reset Password (kosongkan jika tidak diubah)
                </label>
                <input
                  type="password"
                  value={editResetPw}
                  onChange={(e) => setEditResetPw(e.target.value)}
                  placeholder="Password baru minimal 6 karakter"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {editUser.ROLE === 'ORANG_TUA' && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-700">
                    Anak Terhubung ({editChildren.length} terpilih)
                  </div>
                  <input
                    type="text"
                    value={childSearch}
                    onChange={(e) => setChildSearch(e.target.value)}
                    placeholder="Cari nama siswa..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {filteredStudentsForPick.slice(0, 60).map((s) => (
                      <label
                        key={s.SISWA_ID}
                        className="flex items-center gap-2.5 px-3 py-1.5 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={editChildren.includes(s.SISWA_ID)}
                          onChange={() =>
                            toggleChildInList(editChildren, setEditChildren, s.SISWA_ID)
                          }
                        />
                        <span className="font-medium text-slate-800">{s.NAMA_SISWA}</span>
                        <span className="text-slate-400 ml-auto">Kelas {s.KELAS_NAMA}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditUser(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#122D52] rounded-lg"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
