import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { SitabLogo } from '../components/SitabLogo';
import { apiRequest, ApiError } from '../services/api';
import type { PublicUser } from '../types/sitab';

interface LoginPageProps {
  initialized: boolean;
  schoolName: string;
  academicYear: string;
  logoUrl?: string;
  onAuthSuccess: (token: string, user: PublicUser) => void;
}

export function LoginPage({
  initialized,
  schoolName,
  academicYear,
  logoUrl,
  onAuthSuccess,
}: LoginPageProps) {
  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run Admin Setup state
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupNama, setSetupNama] = useState('Administrator SITAB MI Muslimat NU');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [createStaffAccounts, setCreateStaffAccounts] = useState(true);
  const [staffPassword, setStaffPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: { username: username.trim(), password },
      });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (setupPassword.length < 6) {
      setError('Password Administrator minimal 6 karakter.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Konfirmasi password Administrator tidak cocok.');
      return;
    }
    if (createStaffAccounts && staffPassword.length < 6) {
      setError('Password awal untuk akun Petugas/Guru/Orang Tua minimal 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          username: setupUsername.trim(),
          namaLengkap: setupNama.trim(),
          password: setupPassword,
          createStaffAccounts,
          staffPassword,
        },
      });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat akun Administrator.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F8FAFC]">
      {/* Left Institutional Brand Panel */}
      <div className="lg:col-span-5 bg-[#0B1F3A] text-white p-8 sm:p-12 flex flex-col justify-between">
        <div>
          <SitabLogo size={46} variant="light" logoUrl={logoUrl} schoolName={schoolName} />
          <div className="mt-10 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E8C97A]">
              {schoolName} · Tahun Pelajaran {academicYear}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight text-white">
              Digitalisasi Tabungan Siswa yang Transparan dan Teraudit
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md">
              Mencatat tabungan wajib, tabungan reguler, potongan, serta pengajuan penarikan
              dengan kontrol peran Administrator, Petugas Tabungan, Wali Kelas, dan Orang Tua.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 grid grid-cols-2 gap-4 text-xs">
          <div>
            <div className="text-slate-400">Standar Waktu & Mata Uang</div>
            <div className="font-semibold text-white mt-0.5">Asia/Jakarta (WIB) · Rupiah (IDR)</div>
          </div>
          <div>
            <div className="text-slate-400">Arsitektur Data</div>
            <div className="font-semibold text-white mt-0.5">Backend Validasi & Google Sheets Ready</div>
          </div>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {initialized ? (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-[#0B1F3A]">Masuk ke SITAB</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Gunakan akun resmi {schoolName} sesuai peran Anda.
                </p>
              </div>

              {error && (
                <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: admin, lidya, wali1a"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-800"
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-[#122D52] disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  {loading ? 'Memverifikasi...' : 'Masuk ke Sistem'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] mb-1">
                  <ShieldCheck className="w-4 h-4" />
                  Pengaturan Pertama Kali
                </div>
                <h2 className="text-xl font-bold text-[#0B1F3A]">Buat Akun Administrator</h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Data transaksi {schoolName} telah dimuat ke database server. Tetapkan password
                  Administrator pertama untuk mengamankan aplikasi.
                </p>
              </div>

              {error && (
                <div className="mb-4 flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleBootstrapAdmin} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Username Admin
                    </label>
                    <input
                      type="text"
                      required
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      required
                      value={setupNama}
                      onChange={(e) => setSetupNama(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password Administrator (min. 6 karakter)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="Buat password aman"
                      className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Konfirmasi Password Administrator
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={setupConfirm}
                    onChange={(e) => setSetupConfirm(e.target.value)}
                    placeholder="Ulangi password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createStaffAccounts}
                      onChange={(e) => setCreateStaffAccounts(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#1D4ED8]"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      Sekaligus buat akun awal <strong>Petugas (lidya)</strong>,{' '}
                      <strong>Wali Kelas 1A (wali1a)</strong>, dan{' '}
                      <strong>Orang Tua (orangtua1)</strong> untuk pengujian seluruh peran.
                    </span>
                  </label>

                  {createStaffAccounts && (
                    <div className="mt-2.5">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Password Awal Akun Petugas / Guru / Orang Tua
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={createStaffAccounts}
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {loading ? 'Menyimpan...' : 'Aktifkan SITAB & Masuk'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface ForcePasswordChangeProps {
  user: PublicUser;
  onCompleted: (updatedUser: PublicUser) => void;
  onLogout: () => void;
}

export function ForcePasswordChangePage({
  user,
  onCompleted,
  onLogout,
}: ForcePasswordChangeProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password baru tidak sesuai.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ user: PublicUser }>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      onCompleted(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex items-center gap-2 text-[#1D4ED8] text-xs font-semibold mb-2">
          <KeyRound className="w-4 h-4" />
          Wajib Ganti Password Login Pertama
        </div>
        <h2 className="text-xl font-bold text-[#0B1F3A]">Halo, {user.NAMA_LENGKAP}</h2>
        <p className="text-xs text-slate-500 mt-1 mb-5 leading-relaxed">
          Demi keamanan akun tabungan anak Anda, silakan ganti password awal yang diberikan
          Administrator sebelum melanjutkan ke dashboard.
        </p>

        {error && (
          <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password Awal</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru</label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ulangi Password Baru
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onLogout}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              Keluar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-[#122D52] rounded-lg"
            >
              {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
