import { Building2, ChevronRight, Settings2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MASTER_RESOURCES, type MasterResourceKey } from '@jb/contracts';
import { PageHeader } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { MASTER_CONFIGS } from './masterConfigs';

const GROUPS: { title: string; description: string; items: MasterResourceKey[] }[] = [
  {
    title: 'Organisation',
    description: 'Branches, stores and kitchens. One of each today; more can be added later.',
    items: ['branches', 'stores', 'kitchens'],
  },
  {
    title: 'Buying',
    description: 'What you buy, in which units, and from whom.',
    items: ['units', 'material-categories', 'materials', 'suppliers'],
  },
  {
    title: 'Kitchen',
    description: 'What you make and how it is grouped.',
    items: ['sections', 'item-categories', 'food-items'],
  },
  {
    title: 'Costing and stock rules',
    description: 'Extra production costs and the choices staff pick from.',
    items: ['extra-cost-types', 'leftover-actions', 'adjustment-reasons'],
  },
];

/** PRD Part A: everything is set up from screens, not by the developer. */
export const SetupHubPage = () => {
  const { can } = usePermissions();
  const visible = (k: MasterResourceKey) => can(`${MASTER_RESOURCES[k].module}:view`);

  return (
    <>
      <PageHeader
        title="Setup"
        description="Lists can be edited, imported from Excel and exported at any time. Used records are switched off, never deleted."
      />

      {can('settings:view') && (
        <Link
          to="/setup/settings"
          className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand hover:shadow-card"
        >
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-light text-brand">
            <Settings2 className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <p className="font-semibold text-slate-900">Company and system settings</p>
            <p className="text-sm text-slate-500">
              Company name and logo, sign-in security, oil, variance and approval limits.
            </p>
          </div>
          <ChevronRight className="h-5 w-5 text-slate-400" />
        </Link>
      )}

      {GROUPS.map((g) => {
        const items = g.items.filter(visible);
        if (!items.length) return null;
        return (
          <section key={g.title} className="space-y-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-wider text-slate-500 uppercase">
                {g.title === 'Organisation' && <Building2 className="h-4 w-4" />}
                {g.title}
              </h2>
              <p className="text-sm text-slate-400">{g.description}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {items.map((k) => (
                <Link
                  key={k}
                  to={`/setup/${k}`}
                  className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand hover:shadow-card"
                >
                  <p className="flex items-center justify-between font-semibold text-slate-900">
                    {MASTER_CONFIGS[k].title}
                    <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-brand" />
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {MASTER_CONFIGS[k].description}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
};
