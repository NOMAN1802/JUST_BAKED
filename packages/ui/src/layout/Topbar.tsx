import { Bell, ChevronDown, Menu, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTheme } from '../lib/theme';

export interface TopbarMenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export interface TopbarProps {
  onMenuClick: () => void;
  notificationCount?: number;
  onNotificationsClick?: () => void;
  userName?: string;
  userRole?: string;
  userMenu?: TopbarMenuItem[];
  /** Replaces the default bell button (e.g. with a bell that opens a panel). */
  bell?: ReactNode;
  /** Extra controls, such as the branch/kitchen picker. */
  children?: ReactNode;
}

export const Topbar = ({
  onMenuClick,
  notificationCount = 0,
  onNotificationsClick,
  userName,
  userRole,
  userMenu = [],
  bell,
  children,
}: TopbarProps) => {
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur lg:px-8">
      <button
        type="button"
        onClick={onMenuClick}
        className="rounded-lg p-2 text-fg-muted hover:bg-surface-3 lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>
      <div className="flex flex-1 items-center gap-3">{children}</div>
      <button
        type="button"
        onClick={toggle}
        className="rounded-lg p-2 text-fg-muted hover:bg-surface-3 hover:text-brand-fg"
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
      >
        {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </button>
      {bell ?? (
        <button
          type="button"
          onClick={onNotificationsClick}
          className="relative rounded-lg p-2 text-fg-muted hover:bg-surface-3"
          aria-label={`Notifications (${notificationCount})`}
        >
          <Bell className="h-5 w-5" />
          {notificationCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
              {notificationCount > 99 ? '99+' : notificationCount}
            </span>
          )}
        </button>
      )}
      {userName && (
        <div className="relative" ref={ref}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex items-center gap-2 rounded-lg p-1 pr-2 hover:bg-surface-3"
            aria-haspopup="menu"
            aria-expanded={open}
          >
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">
              {userName.slice(0, 1).toUpperCase()}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-sm font-semibold text-fg">{userName}</span>
              {userRole && <span className="block text-xs text-fg-subtle">{userRole}</span>}
            </span>
            {userMenu.length > 0 && <ChevronDown className="h-4 w-4 text-fg-subtle" />}
          </button>
          {open && userMenu.length > 0 && (
            <div
              role="menu"
              className="absolute right-0 z-30 mt-2 w-48 rounded-xl border border-line bg-surface py-1 shadow-card"
            >
              {userMenu.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`block w-full px-4 py-2 text-left text-sm hover:bg-surface-2 ${item.danger ? 'text-danger' : 'text-fg-2'}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </header>
  );
};
