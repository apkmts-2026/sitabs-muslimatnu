import { useCallback, useEffect, useState } from 'react';
import { MainLayout } from './layouts/MainLayout';
import { DashboardPage } from './pages/DashboardPage';
import { ForcePasswordChangePage, LoginPage } from './pages/LoginPage';
import { MigrationPage } from './pages/MigrationPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsBackupPage } from './pages/SettingsBackupPage';
import { StudentsPage } from './pages/StudentsPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { UsersClassesPage } from './pages/UsersClassesPage';
import { WithdrawalsPage } from './pages/WithdrawalsPage';
import { apiRequest, clearAuthToken, setAuthToken } from './services/api';
import type { PageKey, PublicUser, SchoolInfo } from './types/sitab';

const DEFAULT_SCHOOL: SchoolInfo = {
  namaSekolah: 'MI MUSLIMAT NU',
  alamatSekolah: 'Jl. Pendidikan Islam No. 1, Indonesia',
  kepalaSekolah: 'Kepala Madrasah MI Muslimat NU',
  tahunPelajaran: '2026/2027',
  nominalWajibDefault: 2000,
};

export default function App() {
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [initialized, setInitialized] = useState(true);
  const [school, setSchool] = useState<SchoolInfo>(DEFAULT_SCHOOL);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [pendingWithdrawals, setPendingWithdrawals] = useState(0);

  const loadAuthStatus = useCallback(async () => {
    setBootError('');
    try {
      const status = await apiRequest<{
        initialized: boolean;
        schoolName: string;
        schoolAddress: string;
        academicYear: string;
        logoUrl?: string;
      }>('/api/auth/status');
      setInitialized(status.initialized);
      setSchool((prev) => ({
        ...prev,
        namaSekolah: status.schoolName || prev.namaSekolah,
        alamatSekolah: status.schoolAddress || prev.alamatSekolah,
        tahunPelajaran: status.academicYear || prev.tahunPelajaran,
        logoUrl: status.logoUrl || '',
      }));
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : 'Tidak dapat terhubung ke server SITAB.'
      );
    } finally {
      setBootLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const me = await apiRequest<{ user: PublicUser; school: SchoolInfo }>('/api/auth/me');
    setUser(me.user);
    setSchool(me.school);
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const handleAuthSuccess = async (token: string, authedUser: PublicUser) => {
    setAuthToken(token);
    setUser(authedUser);
    setInitialized(true);
    setActivePage('dashboard');
    try {
      await refreshProfile();
    } catch {
      // Keep authedUser from login payload
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    clearAuthToken();
    setUser(null);
    setActivePage('dashboard');
    await loadAuthStatus();
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#0B1F3A] flex items-center justify-center text-white text-sm font-semibold">
        Memuat Sistem Informasi Tabungan Siswa (SITAB)...
      </div>
    );
  }

  if (bootError && !user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0B1F3A]">Koneksi Server SITAB Terganggu</h2>
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
            {bootError}
          </p>
          <button
            type="button"
            onClick={() => {
              setBootLoading(true);
              loadAuthStatus();
            }}
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#122D52] rounded-lg"
          >
            Muat Ulang Koneksi
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        initialized={initialized}
        schoolName={school.namaSekolah}
        academicYear={school.tahunPelajaran}
        logoUrl={school.logoUrl}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  if (user.MUST_CHANGE_PASSWORD) {
    return (
      <ForcePasswordChangePage
        user={user}
        onCompleted={(updated) => setUser(updated)}
        onLogout={handleLogout}
      />
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return (
          <DashboardPage
            user={user}
            school={school}
            onNavigate={setActivePage}
            onPendingCountChange={setPendingWithdrawals}
          />
        );
      case 'transaksi':
        return <TransactionsPage user={user} school={school} />;
      case 'penarikan':
        return (
          <WithdrawalsPage
            user={user}
            onPendingCountChange={setPendingWithdrawals}
          />
        );
      case 'siswa':
        return <StudentsPage user={user} />;
      case 'laporan':
        return <ReportsPage user={user} school={school} />;
      case 'migrasi':
        return user.ROLE === 'ADMIN' ? <MigrationPage /> : null;
      case 'pengguna':
        return user.ROLE === 'ADMIN' ? <UsersClassesPage /> : null;
      case 'logo':
        return user.ROLE === 'ADMIN' ? (
          <SettingsBackupPage
            school={school}
            initialTab="logo"
            onSettingsUpdated={refreshProfile}
          />
        ) : null;
      case 'pengaturan':
        return user.ROLE === 'ADMIN' ? (
          <SettingsBackupPage
            school={school}
            initialTab="settings"
            onSettingsUpdated={refreshProfile}
          />
        ) : null;
      default:
        return (
          <DashboardPage
            user={user}
            school={school}
            onNavigate={setActivePage}
            onPendingCountChange={setPendingWithdrawals}
          />
        );
    }
  };

  return (
    <MainLayout
      user={user}
      school={school}
      activePage={activePage}
      pendingWithdrawals={pendingWithdrawals}
      onNavigate={setActivePage}
      onLogout={handleLogout}
    >
      {renderPage()}
    </MainLayout>
  );
}
