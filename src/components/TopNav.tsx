import React from 'react';
import { User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { isAdminUser } from '../firebase';

export type AppView = 'home' | 'travel-assistant' | 'user-dashboard' | 'contact-form' | 'admin';

interface TopNavProps {
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onGoogleAuth: () => void;
  onSignOut: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  user,
  authReady,
  authLoading,
  authError,
  activeView,
  onSelectView,
  onGoogleAuth,
  onSignOut,
}) => {
  const showUserDashboard = Boolean(authReady && user && !isAdminUser(user));
  const showAdminDashboard = Boolean(authReady && isAdminUser(user));

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'travel-assistant', label: 'Travel Assistant' },
    ...(showUserDashboard ? [{ id: 'user-dashboard' as const, label: 'User Dashboard' }] : []),
    { id: 'contact-form', label: 'Contact Form' },
    ...(showAdminDashboard ? [{ id: 'admin' as const, label: 'Admin' }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-6 px-6">
        <button
          type="button"
          onClick={() => onSelectView('home')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D4ED8]"
        >
          SG–DXB Travel
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectView(item.id)}
                className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                  active
                    ? 'font-semibold text-[#1D4ED8] underline underline-offset-8 decoration-2'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {!authReady ? (
            <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">Loading...</span>
          ) : user ? (
            <div className="flex items-center gap-3">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-full border border-slate-200 object-cover"
                />
              )}
              <span className="hidden sm:inline max-w-[160px] truncate text-xs font-semibold text-slate-800">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onGoogleAuth}
              disabled={authLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{authLoading ? 'Connecting...' : 'Sign In / Sign Up with Google'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile navigation row */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-5 overflow-x-auto border-t border-slate-100 px-6 py-2.5 text-xs font-medium"
      >
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectView(item.id)}
              className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'font-semibold text-[#1D4ED8] underline underline-offset-4 decoration-2'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {authError && (
        <div
          role="alert"
          className="border-t border-red-200 bg-red-50 px-6 py-2 text-center text-xs font-medium text-red-800"
        >
          {authError}
        </div>
      )}
    </header>
  );
};
