import { Plus, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type { FoodItemDto, UnmappedItemDto } from '@jb/contracts';
import {
  Button,
  PageHeader,
  TextField,
  formatDate,
  formatDateTime,
  formatMoney,
  inputClass,
} from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { D, fmtQty } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import {
  useItemMappingsQuery,
  useManualSalesMutation,
  useMapItemMutation,
  useUnmappedItemsQuery,
} from '@/services/salesApi';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

const useFoodItems = () =>
  (useListMasterQuery({ resource: 'food-items', params: { all: 'true', active: 'true' } }).data
    ?.data ?? []) as unknown as FoodItemDto[];

const ItemSelect = ({
  value,
  onChange,
  items,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  items: FoodItemDto[];
  label: string;
}) => (
  <select
    className={inputClass()}
    aria-label={label}
    value={value}
    onChange={(e) => onChange(e.target.value)}
  >
    <option value="">Pick a food item</option>
    {items.map((i) => (
      <option key={i.id} value={i.id}>
        {i.code} · {i.name}
      </option>
    ))}
  </select>
);

/** FR-SAL-04 / AT-10: map an external item once; its waiting lines import at once. */
const UnmappedRow = ({
  u,
  items,
  canMap,
}: {
  u: UnmappedItemDto;
  items: FoodItemDto[];
  canMap: boolean;
}) => {
  const [foodItemId, setFoodItemId] = useState('');
  const [map, state] = useMapItemMutation();
  return (
    <tr>
      <td className="px-4 py-3">
        <span className="font-mono text-xs font-semibold">{u.externalCode ?? '—'}</span>
        <span className="block text-slate-700">{u.externalName ?? ''}</span>
      </td>
      <td className="px-4 py-3 text-right">{u.lines}</td>
      <td className="px-4 py-3 text-right">{fmtQty(u.qty)}</td>
      <td className="px-4 py-3 text-right">{formatMoney(u.netAmount)}</td>
      <td className="px-4 py-3 whitespace-nowrap">{u.firstSeen ? formatDate(u.firstSeen) : '—'}</td>
      <td className="px-4 py-3">
        {canMap && (
          <div className="flex min-w-72 gap-2">
            <ItemSelect
              value={foodItemId}
              onChange={setFoodItemId}
              items={items}
              label={`Food item for ${u.externalCode ?? u.externalName}`}
            />
            <Button
              loading={state.isLoading}
              disabled={!foodItemId}
              onClick={async () => {
                try {
                  const r = await map({
                    externalCode: u.externalCode,
                    externalName: u.externalCode ? null : u.externalName,
                    foodItemId,
                  }).unwrap();
                  toast.success(
                    `Mapped; ${r.imported} line${r.imported === 1 ? '' : 's'} imported`,
                  );
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
            >
              Map
            </Button>
          </div>
        )}
      </td>
    </tr>
  );
};

export const SalesMappingPage = () => {
  const { can } = usePermissions();
  const items = useFoodItems();
  const { data: unmapped, isFetching } = useUnmappedItemsQuery();
  const { data: mappings } = useItemMappingsQuery();
  const head =
    'bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase';
  return (
    <>
      <PageHeader
        title="Item mapping"
        description="Sales app items whose code is not a food item code here. Map each one once; its waiting sales import straight away and later ones match on their own."
      />
      <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="px-4 pt-4 font-semibold text-slate-900">Waiting for mapping</h2>
        <table className="mt-2 min-w-full divide-y divide-slate-100 text-sm">
          <thead className={head}>
            <tr>
              <th className="px-4 py-2">External item</th>
              <th className="px-4 py-2 text-right">Lines</th>
              <th className="px-4 py-2 text-right">Quantity</th>
              <th className="px-4 py-2 text-right">Amount</th>
              <th className="px-4 py-2">First sale</th>
              <th className="px-4 py-2">Map to</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isFetching && !unmapped && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Loading…
                </td>
              </tr>
            )}
            {unmapped?.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Nothing is waiting. Every imported item is mapped.
                </td>
              </tr>
            )}
            {unmapped?.map((u) => (
              <UnmappedRow
                key={`${u.externalCode}|${u.externalName}`}
                u={u}
                items={items}
                canMap={can('salesImport:edit')}
              />
            ))}
          </tbody>
        </table>
      </section>
      <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="px-4 pt-4 font-semibold text-slate-900">Mappings</h2>
        <table className="mt-2 min-w-full divide-y divide-slate-100 text-sm">
          <thead className={head}>
            <tr>
              <th className="px-4 py-2">External code</th>
              <th className="px-4 py-2">External name</th>
              <th className="px-4 py-2">Food item</th>
              <th className="px-4 py-2">Added</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {mappings?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                  No mappings yet. Items whose code matches a food item code need none.
                </td>
              </tr>
            )}
            {mappings?.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2 font-mono text-xs">{m.externalCode ?? '—'}</td>
                <td className="px-4 py-2">{m.externalName ?? '—'}</td>
                <td className="px-4 py-2 font-semibold text-slate-900">{m.foodItem.name}</td>
                <td className="px-4 py-2 text-xs text-slate-500">
                  {m.createdBy?.name} · {formatDateTime(m.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
};

/** FR-SAL-03: the day's sales typed in per item, as a backup. */
export const ManualSalesPage = () => {
  const navigate = useNavigate();
  const items = useFoodItems();
  const [date, setDate] = useState(todayDhaka());
  const [note, setNote] = useState('');
  const [lines, setLines] = useState([{ foodItemId: '', qty: '', netAmount: '' }]);
  const [save, state] = useManualSalesMutation();
  const total = lines.reduce((a, l) => a.plus(D(l.netAmount)), D(0));
  const set = (i: number, patch: Partial<(typeof lines)[number]>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <>
      <PageHeader
        title="Enter sales"
        description="Type a day's sales per item when they cannot be imported. They take finished stock like imported sales."
      />
      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2">
        <TextField
          label="Sale date"
          type="date"
          value={date}
          max={todayDhaka()}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
        <TextField
          label="Note"
          placeholder="e.g. Till was offline"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </section>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem_9rem_2.5rem] items-center gap-2">
            <ItemSelect
              value={l.foodItemId}
              onChange={(v) => set(i, { foodItemId: v })}
              items={items}
              label={`Item ${i + 1}`}
            />
            <input
              inputMode="decimal"
              className={inputClass()}
              placeholder="Quantity"
              aria-label={`Quantity ${i + 1}`}
              value={l.qty}
              onChange={(e) => set(i, { qty: e.target.value })}
            />
            <input
              inputMode="decimal"
              className={inputClass()}
              placeholder="Amount ৳"
              aria-label={`Amount ${i + 1}`}
              value={l.netAmount}
              onChange={(e) => set(i, { netAmount: e.target.value })}
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Remove item ${i + 1}`}
              disabled={lines.length === 1}
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
            />
          </div>
        ))}
        <div className="flex items-center justify-between">
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setLines((ls) => [...ls, { foodItemId: '', qty: '', netAmount: '' }])}
          >
            Add item
          </Button>
          <p className="text-sm font-semibold text-slate-900">
            Total {formatMoney(total.toFixed(2))}
          </p>
        </div>
      </section>
      <div className="flex justify-end">
        <Button
          icon={<Save className="h-4 w-4" />}
          loading={state.isLoading}
          onClick={async () => {
            try {
              const run = await save({ date, note, lines }).unwrap();
              toast.success(
                `${run.number}: ${run.imported} line${run.imported === 1 ? '' : 's'} saved`,
              );
              navigate(`/sales/runs/${run.id}`);
            } catch (e) {
              toast.error(errorMessage(e));
            }
          }}
        >
          Save sales
        </Button>
      </div>
    </>
  );
};
