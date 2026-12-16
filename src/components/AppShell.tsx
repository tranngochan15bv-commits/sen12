import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  BookMarked,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RotateCw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/sen';

interface AppShellProps {
  activeNav: NavSection;
  onNavigate: (nav: NavSection) => void;
  dueCount: number;
  searchQuery: string;
  onSearchSubmit: (query: string) => void;
  displayName: string;
  userEmail: string;
  onLogout: () => void;
  loggingOut?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'notebook', label: 'Sổ tay lỗi sai', icon: BookMarked },
  { id: 'thinking-lab', label: 'Phòng tư duy', icon: Compass },
  { id: 'review', label: 'Ôn tập', icon: RotateCw },
  { id: 'progress', label: 'Tiến bộ', icon: BarChart3 },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeNav,
  onNavigate,
  dueCount,
  searchQuery,
  onSearchSubmit,
  displayName,
  userEmail,
  onLogout,
  loggingOut,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState(searchQuery);

  const handleSearchForm = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit(localSearch);
  };

  const handleNavClick = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F7F6ED] text-[#23352A]">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Thanh điều hướng chính"
        className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 bg-[#173D24] text-[#FAFAEF] border-r border-[#102B1B]"
      >
        <div className="px-6 py-6 border-b border-[#245A2E]">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            aria-label="Về Tổng quan Smart Error Notebook"
            className="text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F1DEAE] rounded cursor-pointer"
          >
            <div className="font-display text-lg font-semibold tracking-tight text-[#FAFAEF] whitespace-nowrap">
              Smart Error Notebook
            </div>
            <div className="text-xs text-[#E9EDDF]/80 mt-0.5">
              SEN · Sổ tay lỗi sai
            </div>
          </button>
        </div>

        <div className="px-4 pt-5 pb-2">
          <button
            type="button"
            onClick={() => handleNavClick('add')}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F1DEAE] text-[#102B1B] font-semibold text-sm hover:bg-[#ebd293] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAFAEF]"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Thêm lỗi sai</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeNav === item.id ||
              (activeNav === 'detail' && item.id === 'notebook');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F1DEAE] ${
                  isActive
                    ? 'bg-[#245A2E] text-[#FAFAEF]'
                    : 'text-[#E9EDDF]/85 hover:bg-[#245A2E]/35 hover:text-[#FAFAEF]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'review' && dueCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-[#F1DEAE]">
                    {dueCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-[#245A2E] space-y-3 text-xs text-[#E9EDDF]/80">
          <div>
            <div className="font-semibold text-[#FAFAEF] truncate">{displayName}</div>
            <div className="text-[#E9EDDF]/65 truncate">{userEmail}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#245A2E]/60 hover:bg-[#245A2E] text-[#FAFAEF] text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-[#FAFAEF]/95 backdrop-blur-xs border-b border-[#E7E5D8] px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#23352A] hover:bg-[#E9EDDF] min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              className="lg:hidden font-display text-base font-semibold text-[#173D24] whitespace-nowrap shrink-0"
            >
              SEN
            </button>

            <form onSubmit={handleSearchForm} className="hidden sm:flex items-center relative w-64 md:w-80">
              <label htmlFor="global-notebook-search" className="sr-only">
                Tìm kiếm trong sổ tay lỗi sai
              </label>
              <Search
                className="w-4 h-4 text-[#718071] absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="global-notebook-search"
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Tìm đề bài, chủ đề, nguyên nhân..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg text-[#23352A] placeholder:text-[#718071] focus:outline-none focus:border-[#245A2E]"
              />
            </form>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('review')}
              className="inline-flex items-center gap-2 text-sm text-[#23352A] hover:text-[#245A2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-[#F1F4EA]"
              aria-label={`Nhắc nhở ôn tập: ${dueCount} bài cần ôn`}
            >
              <Bell className="w-4 h-4 text-[#3F7334]" aria-hidden="true" />
              <span className="hidden md:inline">Cần ôn:</span>
              <span className="font-mono tabular-nums font-semibold text-[#173D24]">
                {dueCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('settings')}
              className="text-sm font-medium text-[#718071] hover:text-[#23352A] whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={`Tài khoản ${displayName}`}
            >
              {displayName}
            </button>

            <button
              type="button"
              onClick={onLogout}
              disabled={loggingOut}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#718071] hover:text-[#B84B43] whitespace-nowrap shrink-0 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-[#F1F4EA]"
              aria-label="Đăng xuất tài khoản"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div
              className="fixed inset-0 bg-[#102B1B]/40"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative w-72 max-w-[85vw] bg-[#173D24] text-[#FAFAEF] flex flex-col h-full shadow-xl z-50">
              <div className="px-5 py-4 border-b border-[#245A2E] flex items-center justify-between">
                <span className="font-display text-base font-semibold">Smart Error Notebook</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Đóng menu"
                  className="p-2 rounded-lg hover:bg-[#245A2E] min-w-[44px] min-h-[44px] flex items-center justify-center"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <div className="p-4">
                <button
                  type="button"
                  onClick={() => handleNavClick('add')}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F1DEAE] text-[#102B1B] font-semibold text-sm min-h-[44px]"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Thêm lỗi sai</span>
                </button>
              </div>
              <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg text-sm font-medium min-h-[44px] ${
                        isActive ? 'bg-[#245A2E] text-[#FAFAEF]' : 'text-[#E9EDDF]/85'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'review' && dueCount > 0 && (
                        <span className="font-mono tabular-nums text-xs text-[#F1DEAE]">
                          {dueCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-[#245A2E] space-y-2 text-xs">
                <div className="text-[#FAFAEF] font-medium truncate">{displayName}</div>
                <div className="text-[#E9EDDF]/65 truncate">{userEmail}</div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLogout();
                  }}
                  disabled={loggingOut}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold min-h-[44px]"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-10 py-6 lg:py-8 max-w-[1200px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
