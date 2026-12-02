import { ArrowLeft, Copy, Pencil, Power, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CHARGE_METHOD_LABELS, type FoodItemDto } from '@jb/contracts';
import {
  Button,
  Modal,
  PageHeader,
  SelectField,
  StatusBadge,
  formatDateTime,
  formatMoney,
} from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { fmtQty, fmtRate } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import {
  useGetRecipeQuery,
  useListRecipesQuery,
  useRecipeActionMutation,
} from '@/services/productionApi';

const BASIS: Record<string, string> = {
  fifo: 'From current price tags',
  partial: 'Part of it priced at the latest cost (not enough stock)',
  standard: 'No stock: priced at the usual price',
  none: 'No price yet',
};

/** FR-RCP-04/05/07: a recipe's versions, its estimated cost from FIFO lots, and copy. */
export const RecipeDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const version = params.get('version') ?? undefined;
  const { can } = usePermissions();
  const { data: r, isLoading, error } = useGetRecipeQuery({ id: id!, version });
  const [act, actState] = useRecipeActionMutation();
  const [copying, setCopying] = useState(false);

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!r) return <p className="text-sm text-danger">{errorMessage(error, 'Recipe not found')}</p>;
  const v = r.version;
  const e = r.estimate;

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <>
      <Link
        to="/recipes"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Recipes
      </Link>
      <PageHeader
        title={r.foodItem.name}
        description={`${r.foodItem.code} · ${r.foodItem.section.name}${r.foodItem.isPrepared ? ' · prepared item' : ''} · one batch (${fmtQty(v.batchQty, v.batchUnit.symbol)}) makes ${fmtQty(v.expectedOutput, r.foodItem.unit)}`}
        actions={
          <>
            {can('recipes:create') && (
              <Button
                variant="secondary"
                icon={<Copy className="h-4 w-4" />}
                onClick={() => setCopying(true)}
              >
                Copy to another item
              </Button>
            )}
            {can('recipes:edit') && (
              <>
                <Button
                  variant="secondary"
                  icon={<Power className="h-4 w-4" />}
                  loading={actState.isLoading}
                  onClick={() =>
                    void run(
                      () => act({ id: r.id, action: 'active', active: !r.active }).unwrap(),
                      r.active ? 'Recipe switched off' : 'Recipe switched on',
                    )
                  }
                >
                  {r.active ? 'Switch off' : 'Switch on'}
                </Button>
                <Button
                  icon={<Pencil className="h-4 w-4" />}
                  onClick={() => navigate(`/recipes/${r.id}/edit`)}
                >
                  Edit
                </Button>
              </>
            )}
          </>
        }
      />

      {!r.active && (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          This recipe is switched off, so it cannot be used for new production.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">Versions</span>
        {r.versions.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setParams(x.isActive ? {} : { version: x.id })}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${x.id === v.id ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
            title={`${x.createdBy.name} · ${formatDateTime(x.createdAt)} · used ${x.usedBy}×`}
          >
            v{x.versionNo}
            {x.isActive && ' · active'}
          </button>
        ))}
        {!v.isActive && can('recipes:edit') && (
          <Button
            size="sm"
            variant="secondary"
            icon={<Star className="h-4 w-4" />}
            loading={actState.isLoading}
            onClick={() =>
              void run(async () => {
                await act({ id: r.id, action: 'activate', versionId: v.id }).unwrap();
                setParams({});
              }, `Version ${v.versionNo} is now active`)
            }
          >
            Make v{v.versionNo} active
          </Button>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Ingredient</th>
                  <th className="px-4 py-3 text-right">Per batch</th>
                  <th className="px-4 py-3 text-right">Estimated cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {v.lines.map((l) => {
                  const est = e.lines.find((x) => x.lineId === l.id);
                  return (
                    <tr key={l.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {l.ingredient.name}
                          {l.ingredientType === 'item' && (
                            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                              Prepared item
                            </span>
                          )}
                          {l.fromOilBatch && (
                            <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                              From oil batch
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-xs text-slate-400">{l.ingredient.code}</p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {fmtQty(l.qty, l.unit.symbol)}
                        {l.unit.symbol !== l.ingredient.unit && (
                          <p className="text-xs text-slate-400">
                            = {fmtQty(l.baseQty, l.ingredient.unit)}
                          </p>
                        )}
                      </td>
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap"
                        title={est ? BASIS[est.basis] : ''}
                      >
                        {est ? formatMoney(est.cost) : '—'}
                        {est && est.basis !== 'fifo' && (
                          <p className="text-xs text-amber-600">{BASIS[est.basis]}</p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <h2 className="mb-2 font-semibold text-slate-900">Default extra costs</h2>
            {v.extraCosts.length === 0 && <p className="text-slate-400">None</p>}
            {v.extraCosts.map((x) => (
              <p key={x.extraCostType.id} className="flex justify-between text-slate-600">
                <span>
                  {x.extraCostType.name}
                  <span className="ml-2 text-xs text-slate-400">
                    {CHARGE_METHOD_LABELS[x.extraCostType.chargeMethod]}
                  </span>
                </span>
                <span>
                  {x.extraCostType.chargeMethod === 'percent_of_material'
                    ? `${x.value}%`
                    : `${formatMoney(x.value)} per batch`}
                </span>
              </p>
            ))}
            {v.note && <p className="mt-3 rounded-lg bg-slate-50 p-2 text-slate-600">{v.note}</p>}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="space-y-1 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <h2 className="mb-2 text-sm font-bold tracking-wider text-slate-500 uppercase">
              Estimated cost
            </h2>
            <p className="flex justify-between text-slate-600">
              Materials <span>{formatMoney(e.materialCost)}</span>
            </p>
            <p className="flex justify-between text-slate-600">
              Prepared items <span>{formatMoney(e.preparedItemCost)}</span>
            </p>
            <p className="flex justify-between text-slate-600">
              Oil (estimate) <span>{formatMoney(e.oilCost)}</span>
            </p>
            <p className="flex justify-between text-slate-600">
              Extra costs <span>{formatMoney(e.extraCost)}</span>
            </p>
            <p className="flex justify-between border-t border-slate-100 pt-2 font-bold text-slate-900">
              Per batch <span>{formatMoney(e.totalPerBatch)}</span>
            </p>
            <p className="flex justify-between text-base font-bold text-brand-dark">
              Per {r.foodItem.unit} <span>{fmtRate(e.perUnit, r.foodItem.unit)}</span>
            </p>
            <p className="pt-2 text-xs text-slate-400">
              From today’s oldest price tags first (FIFO), so it changes as stock moves.
            </p>
          </section>
          <section className="space-y-1 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold tracking-wider text-slate-500 uppercase">
                Version {v.versionNo}
              </h2>
              <StatusBadge status={v.isActive ? 'active' : 'inactive'} />
            </div>
            <p className="text-slate-600">
              By {v.createdBy.name} · {formatDateTime(v.createdAt)}
            </p>
            <p className="text-slate-600">
              Used in {v.usedBy} production{v.usedBy === 1 ? '' : 's'}
            </p>
          </section>
        </aside>
      </div>

      {copying && (
        <CopyModal
          recipeId={r.id}
          foodItemId={r.foodItem.id}
          onClose={() => setCopying(false)}
          onCopied={(newId) => navigate(`/recipes/${newId}`)}
        />
      )}
    </>
  );
};

/** FR-RCP-07: pick an item without a recipe and copy this one to it. */
const CopyModal = ({
  recipeId,
  foodItemId,
  onClose,
  onCopied,
}: {
  recipeId: string;
  foodItemId: string;
  onClose: () => void;
  onCopied: (id: string) => void;
}) => {
  const [target, setTarget] = useState('');
  const items = (useListMasterQuery({
    resource: 'food-items',
    params: { all: 'true', active: 'true' },
  }).data?.data ?? []) as unknown as FoodItemDto[];
  const { data: recipes } = useListRecipesQuery({ limit: 200 });
  const taken = new Set((recipes?.data ?? []).map((x) => x.foodItem.id));
  const [act, state] = useRecipeActionMutation();
  const copy = async () => {
    try {
      const r = await act({ id: recipeId, action: 'copy', body: { foodItemId: target } }).unwrap();
      toast.success(`Copied to ${r.foodItem.name}`);
      onCopied(r.id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Copy recipe"
      description="The copy starts as version 1 of the other item's recipe. You can then change it."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!target} loading={state.isLoading} onClick={() => void copy()}>
            Copy
          </Button>
        </>
      }
    >
      <SelectField
        label="Copy to"
        placeholder="Pick a food item without a recipe"
        options={items
          .filter((i) => i.id !== foodItemId && !taken.has(i.id))
          .map((i) => ({ value: i.id, label: `${i.code} · ${i.name}` }))}
        value={target}
        onChange={(ev) => setTarget(ev.target.value)}
      />
    </Modal>
  );
};
