import { CalendarCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, PageHeader, StatusBadge, TextField, formatDateTime, formatMoney } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { useMonthEndStatusQuery, useRunMonthEndMutation } from '@/services/costingApi';
import { CostingTabs } from './CostingTabs';
import { todayDhaka } from './dates';

const lastMonth = () => {
  const [y, m] = todayDhaka().split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/** FR-CST-03 / BR-08: spread monthly amounts (rent, electricity…) over the month's production. */
export const MonthEndPage = () => {
  const { can } = usePermissions();
  const [month, setMonth] = useState(lastMonth());
  const { data, isFetching } = useMonthEndStatusQuery(month);
  const [run, state] = useRunMonthEndMutation();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const canRun = can('settings:edit');
  const ended = month < todayDhaka().slice(0, 7);
  const pending = (data?.types ?? []).filter((t) => !t.spread);

  const submit = async () => {
    if (
      !window.confirm(
        `Spread ${pending.length} monthly cost${pending.length === 1 ? '' : 's'} over ${month}'s production? This cannot be undone.`,
      )
    )
      return;
    try {
      await run({
        month,
        amounts: pending.map((t) => ({
          extraCostTypeId: t.id,
          amount: amounts[t.id] ?? t.defaultValue,
        })),
      }).unwrap();
      toast.success(`Monthly costs spread for ${month}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <PageHeader
        title="Costing"
        description="At month end, each monthly cost is shared over that month's approved production in its sections, in proportion to material cost. The worker does this at 00:30 on the 1st; the Admin can also do it here with the real amounts."
        actions={<CostingTabs />}
      />
      <div className="w-48">
        <TextField
          label="Month"
          type="month"
          value={month}
          max={todayDhaka().slice(0, 7)}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </div>
      <section className="overflow-x-auto rounded-xl border border-line-soft bg-surface shadow-card">
        <table className="min-w-full divide-y divide-line-soft text-sm">
          <thead className="bg-surface-2 text-left text-[11px] font-bold tracking-wider text-fg-muted uppercase">
            <tr>
              <th className="px-4 py-3">Monthly cost</th>
              <th className="px-4 py-3">Applies to</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3">Spread</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {isFetching && !data && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-fg-subtle">
                  Loading…
                </td>
              </tr>
            )}
            {data && data.types.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-fg-subtle">
                  No extra cost type is charged as a monthly amount. Add one in Setup → Extra cost
                  types.
                </td>
              </tr>
            )}
            {data?.types.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3 font-semibold text-fg">{t.name}</td>
                <td className="px-4 py-3 text-fg-2">
                  {t.sections.length ? t.sections.join(', ') : 'All sections'}
                </td>
                <td className="px-4 py-3 text-right">
                  {t.spread ? (
                    formatMoney(t.spread.amount)
                  ) : canRun && ended ? (
                    <input
                      inputMode="decimal"
                      aria-label={`${t.name} amount`}
                      className="h-10 w-32 rounded-lg border border-line-strong px-3 text-right"
                      value={amounts[t.id] ?? t.defaultValue}
                      onChange={(e) => setAmounts((a) => ({ ...a, [t.id]: e.target.value }))}
                    />
                  ) : (
                    formatMoney(t.defaultValue)
                  )}
                </td>
                <td className="px-4 py-3">
                  {t.spread ? (
                    <span className="text-fg-2">
                      <StatusBadge status="final" /> over {t.spread.productionCount} production
                      {t.spread.productionCount === 1 ? '' : 's'}
                      {Number(t.spread.unallocated) > 0 && (
                        <span className="block text-xs text-amber-700">
                          {formatMoney(t.spread.unallocated)} had no production to carry it
                        </span>
                      )}
                      <span className="block text-xs text-fg-subtle">
                        {t.spread.runBy ? t.spread.runBy.name : 'Scheduled run'} ·{' '}
                        {formatDateTime(t.spread.runAt)}
                      </span>
                    </span>
                  ) : (
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${ended ? 'bg-amber-100 text-amber-700' : 'bg-surface-3 text-fg-muted'}`}
                    >
                      {ended ? 'Not spread yet' : 'Month not ended'}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {!ended && (
        <p className="text-sm text-fg-muted">
          {month} has not ended yet. Until it does, the cost breakdown shows an estimate at last
          month's rate.
        </p>
      )}
      {canRun && ended && pending.length > 0 && (
        <div className="flex justify-end">
          <Button
            icon={<CalendarCheck className="h-4 w-4" />}
            loading={state.isLoading}
            onClick={() => void submit()}
          >
            Spread {month} now
          </Button>
        </div>
      )}
    </>
  );
};
