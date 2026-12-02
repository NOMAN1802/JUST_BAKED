import { NavLink } from 'react-router-dom';
import { cn } from '@jb/ui';

const TABS = [
  { to: '/costing', label: 'Cost breakdown', end: true },
  { to: '/costing/variance', label: 'Variance', end: false },
  { to: '/costing/month-end', label: 'Month end', end: false },
];

export const CostingTabs = () => (
  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold">
    {TABS.map((t) => (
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
