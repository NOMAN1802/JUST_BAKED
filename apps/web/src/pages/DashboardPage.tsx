import {
  AlertTriangle,
  Banknote,
  CookingPot,
  ShoppingCart,
  TrendingUp,
  Warehouse,
} from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatMoney } from '@jb/ui';
import { useGetHealthQuery } from '@/services/healthApi';

const ApiStatus = () => {
  const { data, isLoading, isError } = useGetHealthQuery();
  if (isLoading) return <StatusBadge status="running" />;
  if (isError || !data) return <StatusBadge status="failed" />;
  return <StatusBadge status="active" />;
};

/** Dashboard shell. Phase 9 replaces these placeholder cards with live data (FR-DSH-02). */
export const DashboardPage = () => (
  <>
    <PageHeader
      title="Dashboard"
      description="Purchase, stock, production, sales and margin at a glance."
      actions={
        <span className="flex items-center gap-2 text-xs text-slate-500">
          API <ApiStatus />
        </span>
      }
    />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <StatCard
        label="Purchase today"
        value={formatMoney(0)}
        icon={<ShoppingCart className="h-5 w-5" />}
      />
      <StatCard
        label="Production cost"
        value={formatMoney(0)}
        icon={<CookingPot className="h-5 w-5" />}
      />
      <StatCard
        label="Sales"
        value={formatMoney(0)}
        icon={<Banknote className="h-5 w-5" />}
        accent="bg-emerald-50 text-success"
      />
      <StatCard
        label="Gross margin"
        value="0.0%"
        icon={<TrendingUp className="h-5 w-5" />}
        accent="bg-emerald-50 text-success"
      />
      <StatCard
        label="Stock value"
        value={formatMoney(0)}
        icon={<Warehouse className="h-5 w-5" />}
      />
      <StatCard
        label="Waste cost"
        value={formatMoney(0)}
        icon={<AlertTriangle className="h-5 w-5" />}
        accent="bg-rose-50 text-danger"
        subtitle="No data yet"
      />
    </div>
  </>
);
