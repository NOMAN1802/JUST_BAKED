import { NavLink } from 'react-router-dom';
import type { ReportCategory } from '@jb/contracts';
import { cn } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';

/** Each tab shows a report category (SRS 4.12); the API applies the same rule. */
const TABS: { to: string; label: string; end: boolean; category: ReportCategory }[] = [
  { to: '/costing', label: 'Cost breakdown', end: true, category: 'costing' },
  { to: '/costing/variance', label: 'Variance', end: false, category: 'production' },
  { to: '/costing/month-end', label: 'Month end', end: false, category: 'costing' },
];

export const CostingTabs = () => {
  const { seesReports } = usePermissions();
  const tabs = TABS.filter((t) => seesReports(t.category));
  if (tabs.length < 2) return null;
  return (
    <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold">
      {tabs.map((t) => (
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
};
