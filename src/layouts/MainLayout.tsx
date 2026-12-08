import { useState, type ReactNode } from 'react';
import {
  ArrowDownUp,
  Banknote,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { PageKey, PublicUser, SchoolInfo } from '../types/sitab';
import { roleLabel } from '../utils/format';
import { SitabLogo } from '../components/SitabLogo';

interface MainLayoutProps {
  user: PublicUser;
  school: SchoolInfo;
  activePage: PageKey;
  pendingWithdrawals?: number;
  onNavigate: (page: PageKey) => void;
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  key: PageKey;
  label: string;
  icon: typeof LayoutDashboard;
  roles: PublicUser['ROLE'][];
}

const NAV_ITEMS: NavItem[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['ADMIN', 'PETUGAS', 'GURU', 'ORANG_TUA'],
  },
  {
    key: 'transaksi',
    label: 'Transaksi Tabungan',
    icon: ArrowDownUp,
    roles: ['ADMIN', 'PETUGAS', 'GURU', 'ORANG_TUA'],
  },
  {
    key: 'penarikan',
    label: 'Penarikan Dana',
    icon: Banknote,
    roles: ['ADMIN', 'PETUGAS', 'ORANG_TUA'],
  },
  {
    key: 'siswa',
    label: 'Data Siswa',
    icon: GraduationCap,
    roles: ['ADMIN', 'PETUGAS', 'GURU'],
  },
  {
    key: 'laporan',
    label: 'Laporan Keuangan',
    icon: FileText,
    roles: ['ADMIN', 'PETUGAS', 'GURU', 'ORANG_TUA'],
  },
  {
    key: 'migrasi',
    label: 'Migrasi Excel',
    icon: FileSpreadsheet,
    roles: ['ADMIN'],
  },
  {
    key: 'pengguna',
    label: 'Kelas & Pengguna',
    icon: Users,
    roles: ['ADMIN'],
  },
  {
    key: 'logo',
    label: 'Logo Lembaga',
    icon: ImageIcon,
    roles: ['ADMIN'],
  },
  {
    key: 'pengaturan',
    label: 'Pengaturan & Backup',
    icon: Settings,
    roles: ['ADMIN'],
  },
];

export function MainLayout({
  user,
  school,
  activePage,
  pendingWithdrawals = 0,
  onNavigate,
  onLogout,
  children,
}: MainLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.ROLE));
  const currentItem = visibleNav.find((i) => i.key === activePage) || visibleNav[0];

  const handleNavClick = (key: PageKey) => {
    onNavigate(key);
    setMobileOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0B1F3A] text-white">
      <div className="px-5 py-5 border-b border-white/10">
        <SitabLogo
          size={38}
          variant="light"
          logoUrl={school.logoUrl}
          schoolName={school.namaSekolah}
        />
        <div className="mt-3 pt-3 border-t border-white/10 text-xs text-slate-300 flex items-center justify-between">
          <span className="font-semibold text-[#E8C97A] truncate">{school.namaSekolah}</span>
          <span className="font-mono text-[11px] text-slate-400 shrink-0">{school.tahunPelajaran}</span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavClick(item.key)}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.key === 'penarikan' && pendingWithdrawals > 0 && user.ROLE === 'ADMIN' && (
                <span className="font-mono text-xs font-bold text-[#E8C97A] shrink-0">
                  {pendingWithdrawals}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10">
        <div className="mb-3">
          <div className="text-sm font-semibold text-white truncate">{user.NAMA_LENGKAP}</div>
          <div className="text-xs text-slate-400">
            {roleLabel(user.ROLE)} · @{user.USERNAME}
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar dari SITAB
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-200">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[85vw] h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-300 hover:text-white rounded-lg"
              aria-label="Tutup Menu"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 hidden sm:block">
                SITAB · {school.namaSekolah}
              </div>
              <h1 className="text-base sm:text-lg font-bold text-[#0B1F3A] truncate">
                {currentItem?.label || 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-right">
            <div className="hidden sm:block">
              <div className="text-xs font-semibold text-slate-800">{user.NAMA_LENGKAP}</div>
              <div className="text-[11px] text-slate-500">
                {roleLabel(user.ROLE)} · WIB (Asia/Jakarta)
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
