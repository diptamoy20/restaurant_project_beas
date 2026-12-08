import { useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';

import { logout } from '../features/auth/authSlice';
import { toggleSidebar, toggleTheme } from '../features/ui/uiSlice';
import { Button } from '../components/ui/Button';
import { getInitials, roleLabelMap } from '../utils/auth';

export function Navbar() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { user, role } = useSelector((state) => state.auth);
  const { theme } = useSelector((state) => state.ui);

  const initials = useMemo(() => getInitials(user?.name, user?.email), [user?.email, user?.name]);

  const handleLogout = () => {
    dispatch(logout());
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200/70 bg-[#f7f4ed]/85 backdrop-blur dark:border-slate-800 dark:bg-black/85 lg:px-8 px-4 py-4">
      <div className="flex items-center gap-3">
        <button
          className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 lg:hidden"
          onClick={() => dispatch(toggleSidebar())}
          type="button"
        >
          <span className="sr-only">Toggle sidebar</span>
          <span className="text-lg">=</span>
        </button>
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Restaurant Admin Workspace</h2>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
          onClick={() => dispatch(toggleTheme())}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          type="button"
        >
          {theme === 'dark' ? (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z" />
            </svg>
          ) : (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" />
            </svg>
          )}
        </button>

        <div className="relative">
          <button
            className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-700 dark:bg-slate-900"
            onClick={() => setOpen((value) => !value)}
            type="button"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-sm font-semibold text-amber-800">
              {initials}
            </span>
            <span className="hidden text-left sm:block">
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">{user?.name ?? 'Team Member'}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{roleLabelMap[role] ?? 'User'}</span>
            </span>
          </button>

          {open ? (
            <div className="absolute right-0 mt-3 w-64 rounded-[24px] border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{user?.email}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Manage your current admin session.</p>
              <Button className="mt-4 w-full" onClick={handleLogout} variant="secondary">
                Logout
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

