import { NavLink } from 'react-router-dom';
import { cn } from '@jb/ui';

/** Live stock ↔ daily sheet switch for finished food (FR-FGS-01 / FR-FGS-04). */
export const FinishedTabs = () => (
  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold">
    {[
      { to: '/finished-stock', label: 'Live stock', end: true },
      { to: '/finished-stock/daily', label: 'Daily sheet', end: false },
    ].map((t) => (
      <NavLink
        key={t.to}
        to={t.to}
        end={t.end}
        className={({ isActive }) =>
          cn(
            'rounded-lg px-4 py-2',
            isActive ? 'bg-brand text-white' : 'text-slate-600 hover:bg-slate-50',
          )
        }
      >
        {t.label}
      </NavLink>
    ))}
  </div>
);
