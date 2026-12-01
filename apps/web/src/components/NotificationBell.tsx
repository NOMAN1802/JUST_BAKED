import { Bell, CheckCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDateTime } from '@jb/ui';
import { useMarkNotificationMutation, useNotificationsQuery } from '@/services/stockApi';

const DOT: Record<string, string> = {
  low_stock: 'bg-warning',
  out_of_stock: 'bg-danger',
  approval_requested: 'bg-brand',
  approval_result: 'bg-success',
};

/** FR-NTF-01: the notification bell. Checks for new items every minute. */
export const NotificationBell = () => {
  const { data } = useNotificationsQuery(undefined, {
    pollingInterval: 60_000,
    skipPollingIfUnfocused: true,
  });
  const [mark] = useMarkNotificationMutation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const unread = data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100"
        aria-label={`Notifications (${unread} unread)`}
        aria-expanded={open}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          className="absolute right-0 z-30 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card sm:w-96"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold text-slate-800">Notifications</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void mark('all')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {!data?.data.length && (
              <li className="px-4 py-8 text-center text-sm text-slate-400">Nothing yet</li>
            )}
            {data?.data.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (!n.readAt) void mark(n.id);
                    setOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                  className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.readAt ? '' : 'bg-brand-light/30'}`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? 'bg-slate-200' : (DOT[n.type] ?? 'bg-slate-400')}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-800">{n.title}</span>
                    {n.body && (
                      <span className="block truncate text-xs text-slate-500">{n.body}</span>
                    )}
                    <span className="block text-[11px] text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
