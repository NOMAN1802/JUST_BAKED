import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { FinishedStockRow } from '@jb/contracts';
import { Pagination, formatDate, formatMoney } from '@jb/ui';
import { fmtQty, fmtRate, fmtSignedQty } from '@/lib/num';
import { useFinishedLedgerQuery, useFinishedLotsQuery } from '@/services/productionApi';

const TXN: Record<string, string> = {
  production: 'Produced',
  production_use: 'Used as ingredient',
  sale: 'Sold',
  conversion: 'Turned into another item',
  staff_meal: 'Staff meal',
  waste: 'Waste',
  cost_adjustment: 'Cost updated',
};

/** Where a movement came from: a production or a leftover entry. */
const linkFor = (type: string, id: string) =>
  ['waste', 'staff_meal', 'conversion'].includes(type)
    ? `/leftovers/${id}`
    : type === 'sale'
      ? null
      : `/production/${id}`;

/** FR-FGS-01/02: a food item's finished lots (FIFO) and every movement. */
export const FinishedStockDrawer = ({
  row,
  onClose,
}: {
  row: FinishedStockRow;
  onClose: () => void;
}) => {
  const [tab, setTab] = useState<'lots' | 'ledger'>('lots');
  const [page, setPage] = useState(1);
  const unit = row.item.unit;
  const lots = useFinishedLotsQuery({ foodItemId: row.item.id });
  const ledger = useFinishedLedgerQuery(
    { foodItemId: row.item.id, page },
    { skip: tab !== 'ledger' },
  );

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={row.item.name}
    >
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div className="relative flex h-full w-full max-w-3xl flex-col bg-surface shadow-xl">
        <div className="flex items-start justify-between border-b border-line-soft px-6 py-4">
          <div>
            <p className="font-mono text-xs text-fg-subtle">{row.item.code}</p>
            <h2 className="text-lg font-bold text-fg">{row.item.name}</h2>
            <p className="text-sm text-fg-muted">
              {fmtQty(row.qty, unit)} in stock · {formatMoney(row.value)}
              {row.avgCost && ` · average ${fmtRate(row.avgCost, unit)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-fg-subtle hover:text-fg-2"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex gap-1 border-b border-line-soft px-6">
          {(
            [
              ['lots', 'Lots'],
              ['ledger', 'Movements'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === k ? 'border-brand text-brand-fg' : 'border-transparent text-fg-muted hover:text-fg'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'lots' && (
            <table className="min-w-full text-sm">
              <thead className="text-left text-[11px] font-bold tracking-wider text-fg-muted uppercase">
                <tr>
                  <th className="py-2">Lot</th>
                  <th className="py-2">Made</th>
                  <th className="py-2">From</th>
                  <th className="py-2 text-right">Left</th>
                  <th className="py-2 text-right">Cost</th>
                  <th className="py-2 text-right">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {lots.data?.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-fg-subtle">
                      Nothing in stock
                    </td>
                  </tr>
                )}
                {lots.data?.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 font-mono text-xs font-semibold">{l.lotNo}</td>
                    <td className="py-2">{formatDate(l.producedDate)}</td>
                    <td className="py-2">
                      {l.production ? (
                        <Link
                          to={`/production/${l.production.id}`}
                          className="text-brand-fg hover:underline"
                        >
                          {l.production.number}
                        </Link>
                      ) : (
                        l.source
                      )}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {fmtQty(l.qtyRemaining, unit)}
                      <span className="block text-xs text-fg-subtle">of {fmtQty(l.qtyIn)}</span>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {fmtRate(l.unitCost, unit)}
                    </td>
                    <td className="py-2 text-right">{formatMoney(l.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'ledger' && (
            <div className="space-y-3">
              <table className="min-w-full text-sm">
                <thead className="text-left text-[11px] font-bold tracking-wider text-fg-muted uppercase">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">Movement</th>
                    <th className="py-2">Lot</th>
                    <th className="py-2 text-right">Quantity</th>
                    <th className="py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {ledger.data?.data.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2">{formatDate(r.txnDate)}</td>
                      <td className="py-2">
                        <span className="block">{TXN[r.txnType] ?? r.txnType}</span>
                        {linkFor(r.txnType, r.txnId) ? (
                          <Link
                            to={linkFor(r.txnType, r.txnId)!}
                            className="text-xs text-brand-fg hover:underline"
                          >
                            {r.txnRef}
                          </Link>
                        ) : (
                          <span className="text-xs text-fg-subtle">{r.txnRef}</span>
                        )}
                      </td>
                      <td className="py-2 font-mono text-xs">{r.lotNo ?? '—'}</td>
                      <td
                        className={`py-2 text-right whitespace-nowrap ${r.qtyChange.startsWith('-') ? 'text-rose-600' : 'text-emerald-700'}`}
                      >
                        {fmtSignedQty(r.qtyChange, unit)}
                        <span className="block text-xs text-fg-subtle">
                          {formatMoney(r.valueChange)}
                        </span>
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {fmtQty(r.balanceQty, unit)}
                        <span className="block text-xs text-fg-subtle">
                          {formatMoney(r.balanceValue)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {ledger.data && (
                <Pagination
                  page={ledger.data.meta.page}
                  totalPages={ledger.data.meta.totalPages}
                  total={ledger.data.meta.total}
                  onPageChange={setPage}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
