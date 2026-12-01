import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { LiveStockRow } from '@jb/contracts';
import { Pagination, formatDate, formatMoney } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { fmtQty, fmtRate, fmtSignedQty } from '@/lib/num';
import { usePriceHistoryQuery } from '@/services/purchasesApi';
import { useMaterialLedgerQuery, useMaterialLotsQuery } from '@/services/stockApi';

const TXN: Record<string, string> = {
  opening: 'Opening stock',
  purchase: 'Purchase',
  production_use: 'Used in production',
  oil_batch_issue: 'Oil batch',
  return: 'Returned',
  damage: 'Damage',
  adjustment: 'Stock count',
  reversal: 'Reversal',
};

const linkFor = (type: string, id: string) =>
  type === 'purchase' || type === 'reversal'
    ? `/purchases/${id}`
    : type === 'damage'
      ? `/stock/damage/${id}`
      : type === 'adjustment'
        ? `/stock/count/${id}`
        : null;

/** FR-STK-02/03, FR-PUR-06: a material's price tags, its ledger and its price history. */
export const MaterialStockDrawer = ({
  row,
  onClose,
}: {
  row: LiveStockRow;
  onClose: () => void;
}) => {
  const { can } = usePermissions();
  const [tab, setTab] = useState<'lots' | 'ledger' | 'prices'>('lots');
  const [page, setPage] = useState(1);
  const unit = row.material.baseUnit;
  const lots = useMaterialLotsQuery({ materialId: row.material.id });
  const ledger = useMaterialLedgerQuery(
    { materialId: row.material.id, page },
    { skip: tab !== 'ledger' },
  );
  const prices = usePriceHistoryQuery({ materialId: row.material.id }, { skip: tab !== 'prices' });

  const tabs = [
    { key: 'lots' as const, label: 'Price tags' },
    { key: 'ledger' as const, label: 'Movements' },
    ...(can('purchases:view') ? [{ key: 'prices' as const, label: 'Price history' }] : []),
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={row.material.name}
    >
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div className="relative flex h-full w-full max-w-3xl flex-col bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <p className="font-mono text-xs text-slate-400">{row.material.code}</p>
            <h2 className="text-lg font-bold text-slate-900">{row.material.name}</h2>
            <p className="text-sm text-slate-500">
              {fmtQty(row.qty, unit)} in stock · {formatMoney(row.value)}
              {row.avgCost && ` · average ${fmtRate(row.avgCost, unit)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex gap-1 border-b border-slate-100 px-6">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === t.key ? 'border-brand text-brand' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 text-sm">
          {tab === 'lots' && (
            <>
              <p className="mb-3 text-xs text-slate-500">
                Used oldest first. Each purchase line is its own price tag.
              </p>
              <table className="min-w-full">
                <thead className="text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="py-2">Tag</th>
                    <th className="py-2">Received</th>
                    <th className="py-2">From</th>
                    <th className="py-2 text-right">Left / in</th>
                    <th className="py-2 text-right">Cost</th>
                    <th className="py-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lots.data?.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 font-mono text-xs font-semibold">{l.lotNo}</td>
                      <td className="py-2">{formatDate(l.receivedDate)}</td>
                      <td className="py-2 text-slate-500">
                        {l.supplier ??
                          (l.source === 'opening'
                            ? 'Opening stock'
                            : l.source === 'adjustment'
                              ? 'Stock count'
                              : l.source)}
                      </td>
                      <td className="py-2 text-right">
                        {fmtQty(l.qtyRemaining)} / {fmtQty(l.qtyIn, unit)}
                      </td>
                      <td className="py-2 text-right">{fmtRate(l.unitCost, unit)}</td>
                      <td className="py-2 text-right">{formatMoney(l.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lots.data?.length === 0 && (
                <p className="py-6 text-center text-slate-400">No stock left</p>
              )}
            </>
          )}

          {tab === 'ledger' && (
            <div className="space-y-3">
              <table className="min-w-full">
                <thead className="text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">What</th>
                    <th className="py-2">Tag</th>
                    <th className="py-2 text-right">Change</th>
                    <th className="py-2 text-right">Value</th>
                    <th className="py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.data?.data.map((r) => {
                    const to = linkFor(r.txnType, r.txnId);
                    return (
                      <tr key={r.id}>
                        <td className="py-2 whitespace-nowrap">{formatDate(r.txnDate)}</td>
                        <td className="py-2">
                          {TXN[r.txnType] ?? r.txnType}
                          <span className="block font-mono text-xs text-slate-400">
                            {to ? (
                              <Link to={to} className="hover:text-brand hover:underline">
                                {r.txnRef}
                              </Link>
                            ) : (
                              r.txnRef
                            )}
                          </span>
                        </td>
                        <td className="py-2 font-mono text-xs">{r.lotNo ?? '—'}</td>
                        <td
                          className={`py-2 text-right font-semibold ${r.qtyChange.startsWith('-') ? 'text-rose-600' : 'text-emerald-600'}`}
                        >
                          {fmtSignedQty(r.qtyChange, unit)}
                        </td>
                        <td className="py-2 text-right text-slate-500">
                          {formatMoney(r.valueChange)}
                        </td>
                        <td className="py-2 text-right">{fmtQty(r.balanceQty, unit)}</td>
                      </tr>
                    );
                  })}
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

          {tab === 'prices' && prices.data && (
            <div className="space-y-4">
              <div className="grid grid-cols-4 gap-3">
                {(['last', 'lowest', 'highest', 'average'] as const).map((k) => (
                  <div key={k} className="rounded-xl bg-slate-50 p-3">
                    <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                      {k}
                    </p>
                    <p className="font-bold text-slate-900">
                      {prices.data?.stats[k] ? fmtRate(prices.data.stats[k], unit) : '—'}
                    </p>
                  </div>
                ))}
              </div>
              <table className="min-w-full">
                <thead className="text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">Purchase</th>
                    <th className="py-2">Supplier</th>
                    <th className="py-2 text-right">Quantity</th>
                    <th className="py-2 text-right">Price paid</th>
                    <th className="py-2 text-right">With charges</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...prices.data.points].reverse().map((pt) => (
                    <tr key={`${pt.purchaseId}-${pt.basePrice}-${pt.baseQty}`}>
                      <td className="py-2">{formatDate(pt.date)}</td>
                      <td className="py-2 font-mono text-xs">
                        <Link
                          to={`/purchases/${pt.purchaseId}`}
                          className="hover:text-brand hover:underline"
                        >
                          {pt.purchaseNumber}
                        </Link>
                      </td>
                      <td className="py-2">{pt.supplier}</td>
                      <td className="py-2 text-right">{fmtQty(pt.baseQty, unit)}</td>
                      <td className="py-2 text-right">{fmtRate(pt.basePrice, unit)}</td>
                      <td className="py-2 text-right">{fmtRate(pt.landedUnitCost, unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {prices.data.points.length === 0 && (
                <p className="py-6 text-center text-slate-400">No approved purchases yet</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
