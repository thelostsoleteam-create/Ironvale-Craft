import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { PageView, UserProfile } from '../types';

interface NavbarProps {
  activeView: PageView;
  onNavigate: (view: PageView) => void;
  user: UserProfile | null;
  serverName?: string;
}

const NAV_LINKS: Array<{ view: PageView; label: string }> = [
  { view: 'home', label: 'Home' },
  { view: 'announcements', label: 'Announcements' },
  { view: 'rules', label: 'Rules' },
  { view: 'forum', label: 'Forum' },
];

export function Navbar({ activeView, onNavigate, user, serverName }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: PageView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  const primaryLabel = user ? user.nickName : 'Sign In';
  const primaryTarget: PageView = user ? 'profile' : 'login';

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0d1012]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 py-3 sm:py-4">
        {/* Zone 1: Single-element text wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-lg font-bold tracking-tight text-[#f0ede6] whitespace-nowrap shrink-0 hover:text-emerald-400 transition-colors cursor-pointer truncate max-w-[65vw] sm:max-w-none"
        >
          {serverName || 'Ironvale Craft'}
        </button>

        {/* Zone 2: concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {NAV_LINKS.map((item) => {
            const isActive = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleNav(item.view)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 border-b-2 ${
                  isActive
                    ? 'text-[#f0ede6] border-emerald-500'
                    : 'text-[#a1a8b0] border-transparent hover:text-[#f0ede6]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav(primaryTarget)}
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {primaryLabel}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/10 text-[#f0ede6] hover:bg-white/5 cursor-pointer"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-white/10 bg-[#121619] px-4 sm:px-6 py-3 space-y-1.5">
          {NAV_LINKS.map((item) => (
            <button
              key={item.view}
              type="button"
              onClick={() => handleNav(item.view)}
              className={`flex items-center w-full min-h-[44px] text-left rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeView === item.view
                  ? 'bg-emerald-500/10 text-emerald-400'
                  : 'text-[#c4cad0] hover:bg-white/5'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleNav(primaryTarget)}
            className="mt-2 flex items-center justify-center w-full min-h-[44px] rounded-lg bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-500 cursor-pointer"
          >
            {primaryLabel}
          </button>
        </div>
      )}
    </header>
  );
}
