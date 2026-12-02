import { useListOilBatchesQuery } from '@/services/oilApi';
import {
  AlertTriangle,
  Banknote,
  ClipboardCheck,
  CookingPot,
  ShoppingCart,
  TrendingUp,
  Warehouse,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader, StatCard, formatDate, formatMoney } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { AdminDashboardPage } from './AdminDashboardPage';
import { fmtQty } from '@/lib/num';
import { useApprovalsQuery, useLiveStockQuery, useStockAlertsQuery } from '@/services/stockApi';

const APPROVE = [
  'purchases:approve',
  'stockAdjustments:approve',
  'production:approve',
  'oilBatches:approve',
  'leftovers:approve',
] as const;
const SEE_STOCK = [
  'purchases:view',
  'stockAdjustments:view',
  'openingStock:view',
  'dashboard:view',
] as const;

/**
 * Dashboard. Stock value, warnings and approvals are live (FR-DSH-04); the money cards fill in
 * as production (Phase 5–7) and sales (Phase 8) arrive, and the full dashboard comes in Phase 9.
 */
/** FR-DSH-05: the role dashboard (alerts, approvals, today's stock) for users without the Admin dashboard. */
const RoleDashboard = () => {
  const { can } = usePermissions();
  const seesStock = can(SEE_STOCK);
  const approves = can(APPROVE);
  const { data: alerts } = useStockAlertsQuery(undefined, {
    skip: !seesStock,
    pollingInterval: 120_000,
  });
  const { data: stock } = useLiveStockQuery({ page: 1, limit: 1 }, { skip: !seesStock });
  const { data: openOil } = useListOilBatchesQuery(
    { status: 'open', limit: 50 },
    { skip: !can('oilBatches:view') },
  );
  const staleOil = (openOil?.data ?? []).filter((b) => b.stale);
  const { data: approvals } = useApprovalsQuery(undefined, {
    skip: !approves,
    pollingInterval: 120_000,
  });
  const waiting = approvals?.filter((a) => !a.own).length ?? 0;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Purchase, stock, production, sales and margin at a glance."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {seesStock && (
          <StatCard
            label="Stock value"
            value={formatMoney(stock?.totalValue ?? 0)}
            icon={<Warehouse className="h-5 w-5" />}
            subtitle="Raw materials, at their price tags"
          />
        )}
        {approves && (
          <Link to="/approvals" className="block">
            <StatCard
              label="Waiting for approval"
              value={waiting}
              icon={<ClipboardCheck className="h-5 w-5" />}
              accent={waiting ? 'bg-amber-50 text-warning' : undefined}
              subtitle={waiting ? 'Open the approvals inbox' : 'Nothing waiting'}
            />
          </Link>
        )}
        {seesStock && (
          <StatCard
            label="Stock warnings"
            value={alerts?.length ?? 0}
            icon={<AlertTriangle className="h-5 w-5" />}
            accent={alerts?.length ? 'bg-rose-50 text-danger' : undefined}
            subtitle={
              alerts?.length
                ? `${alerts.filter((a) => a.type === 'out').length} out of stock`
                : 'All above their limits'
            }
          />
        )}
        <StatCard
          label="Purchase today"
          value="—"
          icon={<ShoppingCart className="h-5 w-5" />}
          subtitle="Phase 9"
        />
        <StatCard
          label="Production cost"
          value="—"
          icon={<CookingPot className="h-5 w-5" />}
          subtitle="Phase 5"
        />
        <StatCard
          label="Sales and margin"
          value="—"
          icon={<Banknote className="h-5 w-5" />}
          accent="bg-emerald-50 text-success"
          subtitle="Phase 8"
        />
        <StatCard
          label="Gross margin"
          value="—"
          icon={<TrendingUp className="h-5 w-5" />}
          accent="bg-emerald-50 text-success"
          subtitle="Phase 8"
        />
      </div>

      {staleOil.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold tracking-wider text-slate-500 uppercase">
            Old oil batches
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {staleOil.map((b) => (
              <Link
                key={b.id}
                to={`/oil-batches/${b.id}`}
                className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm transition hover:shadow-card"
              >
                <span className="font-semibold text-slate-900">
                  {b.number} · {b.material.name}
                </span>
                <span className="text-amber-700">open since {formatDate(b.date)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {seesStock && alerts && alerts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold tracking-wider text-slate-500 uppercase">
            Low and out of stock
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {alerts.map((a) => (
              <Link
                key={a.id}
                to={
                  a.objectType === 'food_item'
                    ? `/finished-stock?item=${a.object.id}`
                    : `/stock/live?material=${a.object.id}`
                }
                className={`flex items-center justify-between rounded-xl border p-3 text-sm transition hover:shadow-card ${a.type === 'out' ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'}`}
              >
                <span className="font-semibold text-slate-900">{a.object.name}</span>
                <span
                  className={a.type === 'out' ? 'font-semibold text-rose-700' : 'text-amber-700'}
                >
                  {a.type === 'out'
                    ? 'Out of stock'
                    : `${fmtQty(a.qty, a.object.unit)} left · limit ${fmtQty(a.limit, a.object.unit)}`}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
};

/** FR-DSH-01/05: the full Admin dashboard for users with dashboard access, else the role dashboard. */
export const DashboardPage = () => {
  const { can } = usePermissions();
  return can('dashboard:view') ? <AdminDashboardPage /> : <RoleDashboard />;
};
