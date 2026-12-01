import {
  CHARGE_METHOD_LABELS,
  CHARGE_METHODS,
  LEFTOVER_EFFECT_LABELS,
  LEFTOVER_EFFECTS,
  UNIT_DIMENSIONS,
  type AdjustmentReasonDto,
  type BranchDto,
  type ExtraCostTypeDto,
  type FoodItemDto,
  type KitchenDto,
  type LeftoverActionDto,
  type MasterResourceKey,
  type MaterialDto,
  type NamedDto,
  type StoreDto,
  type SupplierDto,
  type UnitDto,
} from '@jb/contracts';
import { formatMoney } from '@jb/ui';
import type { MasterRow } from '@/services/masterApi';
import { Tag } from './cells';
import { defineConfig, type MasterConfig } from './types';

const strong = (v: string) => <span className="font-semibold text-slate-900">{v}</span>;
const mono = (v: string) => (
  <span className="font-mono text-xs font-semibold text-slate-700">{v}</span>
);
const unitLabel = (u: MasterRow) => `${String(u.symbol)} (${String(u.name)})`;
const materialLabel = (m: MasterRow) => `${String(m.code)} · ${String(m.name)}`;

const named = (resource: MasterResourceKey, title: string, singular: string, description: string) =>
  defineConfig<NamedDto>({
    resource,
    title,
    singular,
    description,
    columns: [{ key: 'name', header: 'Name', render: (r) => strong(r.name) }],
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true, wide: true }],
    toForm: (r) => ({ name: r?.name ?? '' }),
  });

const codeName = (prefix: string) => [
  {
    name: 'code',
    label: 'Code',
    type: 'text' as const,
    required: true,
    hint: `Short unique code, e.g. ${prefix}`,
  },
  { name: 'name', label: 'Name', type: 'text' as const, required: true },
];

const branchUnit = (
  resource: 'stores' | 'kitchens',
  title: string,
  singular: string,
  description: string,
) =>
  defineConfig<StoreDto | KitchenDto>({
    resource,
    title,
    singular,
    description,
    columns: [
      { key: 'code', header: 'Code', render: (r) => mono(r.code) },
      { key: 'name', header: 'Name', render: (r) => strong(r.name) },
      { key: 'branch', header: 'Branch', render: (r) => r.branch.name },
    ],
    fields: [
      ...codeName(resource === 'stores' ? 'MAIN-STORE' : 'MAIN-KITCHEN'),
      { name: 'branchId', label: 'Branch', type: 'select', lookup: 'branches', required: true },
    ],
    toForm: (r) => ({ code: r?.code ?? '', name: r?.name ?? '', branchId: r?.branch.id ?? '' }),
  });

export const MASTER_CONFIGS: Record<MasterResourceKey, MasterConfig> = {
  branches: defineConfig<BranchDto>({
    resource: 'branches',
    title: 'Branches',
    singular: 'branch',
    description: 'One branch for now. Add more later without code changes (NFR-09).',
    columns: [
      { key: 'code', header: 'Code', render: (r) => mono(r.code) },
      { key: 'name', header: 'Name', render: (r) => strong(r.name) },
    ],
    fields: codeName('MAIN'),
    toForm: (r) => ({ code: r?.code ?? '', name: r?.name ?? '' }),
  }),
  stores: branchUnit(
    'stores',
    'Stores',
    'store',
    'Where raw materials are kept. Every stock movement records its store.',
  ),
  kitchens: branchUnit(
    'kitchens',
    'Kitchens',
    'kitchen',
    'Where food is made. Kitchen staff only see their own kitchen.',
  ),
  sections: named(
    'sections',
    'Sections',
    'section',
    'Business lines: Restaurant, Bakery, Catering, Frozen Food.',
  ),
  units: defineConfig<UnitDto>({
    resource: 'units',
    title: 'Units',
    singular: 'unit',
    description: 'Units and their conversion to the base unit of each dimension (kg, L, pc).',
    columns: [
      { key: 'name', header: 'Name', render: (r) => strong(r.name) },
      { key: 'symbol', header: 'Symbol', render: (r) => mono(r.symbol) },
      {
        key: 'dimension',
        header: 'Dimension',
        render: (r) => <span className="capitalize">{r.dimension}</span>,
      },
      {
        key: 'factor',
        header: 'Conversion',
        render: (r) =>
          `1 ${r.symbol} = ${r.factor} ${{ weight: 'kg', volume: 'L', count: 'pc' }[r.dimension]}`,
      },
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'symbol', label: 'Symbol', type: 'text', required: true },
      {
        name: 'dimension',
        label: 'Dimension',
        type: 'select',
        required: true,
        options: UNIT_DIMENSIONS.map((d) => ({
          value: d,
          label: d[0]!.toUpperCase() + d.slice(1),
        })),
        hint: 'Units only convert within one dimension',
      },
      {
        name: 'factor',
        label: 'Base units in one',
        type: 'decimal',
        required: true,
        hint: 'kg = 1, g = 0.001, dozen = 12',
      },
    ],
    toForm: (r) => ({
      name: r?.name ?? '',
      symbol: r?.symbol ?? '',
      dimension: r?.dimension ?? '',
      factor: r?.factor ?? '',
    }),
  }),
  'material-categories': named(
    'material-categories',
    'Material categories',
    'category',
    'Groups for raw materials: Dry goods, Dairy, Oil, Meat, Packaging…',
  ),
  'item-categories': named(
    'item-categories',
    'Food item categories',
    'category',
    'Groups for the food you make: Burgers, Cakes, Breads…',
  ),
  materials: defineConfig<MaterialDto>({
    resource: 'materials',
    title: 'Raw materials',
    singular: 'material',
    description: 'Everything bought from suppliers. Stock is always counted in the base unit.',
    columns: [
      { key: 'code', header: 'Code', render: (r) => mono(r.code) },
      {
        key: 'name',
        header: 'Name',
        render: (r) => (
          <div className="flex items-center gap-2">
            {strong(r.name)}
            <Tag on={r.isReusable} label="Reusable" />
          </div>
        ),
      },
      { key: 'category', header: 'Category', render: (r) => r.category.name },
      {
        key: 'unit',
        header: 'Units',
        render: (r) => (
          <span>
            {r.baseUnit.symbol}
            {r.purchaseUnits.length > 0 && (
              <span className="text-xs text-slate-400">
                {' '}
                · buy in {r.purchaseUnits.map((u) => u.symbol).join(', ')}
              </span>
            )}
          </span>
        ),
      },
      {
        key: 'price',
        header: 'Usual price',
        className: 'text-right',
        render: (r) => `${formatMoney(r.standardPrice)}/${r.baseUnit.symbol}`,
      },
      {
        key: 'limit',
        header: 'Low-stock limit',
        className: 'text-right',
        render: (r) => `${Number(r.lowStockLimit)} ${r.baseUnit.symbol}`,
      },
    ],
    fields: [
      ...codeName('FLOUR'),
      {
        name: 'categoryId',
        label: 'Category',
        type: 'select',
        lookup: 'material-categories',
        required: true,
      },
      {
        name: 'baseUnitId',
        label: 'Base unit',
        type: 'select',
        lookup: 'units',
        lookupLabel: unitLabel,
        required: true,
        hint: 'Stock and cost are kept in this unit',
      },
      { name: 'standardPrice', label: 'Usual price (৳ per base unit)', type: 'decimal' },
      {
        name: 'lowStockLimit',
        label: 'Low-stock limit (base units)',
        type: 'decimal',
        hint: 'A warning shows at or below this',
      },
      {
        name: 'countToWeightFactor',
        label: 'Kg per piece',
        type: 'decimal',
        hint: 'Only for items bought by count and used by weight, like eggs',
      },
      {
        name: 'isReusable',
        label: 'Reusable',
        type: 'checkbox',
        description: 'Shared across productions, like frying oil (oil batches)',
      },
      {
        name: 'purchaseUnitIds',
        label: 'Can be bought in',
        type: 'multi',
        lookup: 'units',
        lookupLabel: unitLabel,
        wide: true,
      },
    ],
    toForm: (r) => ({
      code: r?.code ?? '',
      name: r?.name ?? '',
      categoryId: r?.category.id ?? '',
      baseUnitId: r?.baseUnit.id ?? '',
      purchaseUnitIds: r?.purchaseUnits.map((u) => u.id) ?? [],
      standardPrice: r?.standardPrice ?? '0',
      lowStockLimit: r?.lowStockLimit ?? '0',
      isReusable: r?.isReusable ?? false,
      countToWeightFactor: r?.countToWeightFactor ?? '',
    }),
  }),
  suppliers: defineConfig<SupplierDto>({
    resource: 'suppliers',
    title: 'Suppliers',
    singular: 'supplier',
    description: 'Who you buy from, and what they supply.',
    columns: [
      { key: 'name', header: 'Name', render: (r) => strong(r.name) },
      { key: 'contact', header: 'Contact', render: (r) => r.contactPerson ?? '—' },
      { key: 'phone', header: 'Phone', render: (r) => r.phone ?? '—' },
      {
        key: 'materials',
        header: 'Supplies',
        render: (r) => (r.materials.length ? r.materials.map((m) => m.name).join(', ') : '—'),
      },
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'contactPerson', label: 'Contact person', type: 'text' },
      { name: 'phone', label: 'Phone', type: 'tel' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'address', label: 'Address', type: 'text', wide: true },
      {
        name: 'materialIds',
        label: 'Materials supplied',
        type: 'multi',
        lookup: 'materials',
        lookupLabel: materialLabel,
        wide: true,
      },
    ],
    toForm: (r) => ({
      name: r?.name ?? '',
      contactPerson: r?.contactPerson ?? '',
      phone: r?.phone ?? '',
      email: r?.email ?? '',
      address: r?.address ?? '',
      materialIds: r?.materials.map((m) => m.id) ?? [],
    }),
  }),
  'food-items': defineConfig<FoodItemDto>({
    resource: 'food-items',
    title: 'Food items',
    singular: 'food item',
    description:
      'What the kitchens make. Prepared items (dough, sauce) can be used in other recipes.',
    columns: [
      { key: 'code', header: 'Code', render: (r) => mono(r.code) },
      {
        key: 'name',
        header: 'Name',
        render: (r) => (
          <div className="flex items-center gap-2">
            {strong(r.name)}
            <Tag on={r.isPrepared} label="Prepared" />
          </div>
        ),
      },
      { key: 'category', header: 'Category', render: (r) => r.category.name },
      { key: 'section', header: 'Section', render: (r) => r.section.name },
      { key: 'unit', header: 'Unit', render: (r) => r.unit.symbol },
      {
        key: 'weight',
        header: 'Weight / unit',
        className: 'text-right',
        render: (r) => (r.weightPerUnitKg ? `${Number(r.weightPerUnitKg)} kg` : '—'),
      },
    ],
    fields: [
      ...codeName('CB-01'),
      {
        name: 'categoryId',
        label: 'Category',
        type: 'select',
        lookup: 'item-categories',
        required: true,
      },
      { name: 'sectionId', label: 'Section', type: 'select', lookup: 'sections', required: true },
      {
        name: 'unitId',
        label: 'Unit',
        type: 'select',
        lookup: 'units',
        lookupLabel: unitLabel,
        required: true,
        hint: 'piece, kg, plate, box…',
      },
      {
        name: 'weightPerUnitKg',
        label: 'Weight per unit (kg)',
        type: 'decimal',
        hint: 'Used to split frying-oil cost by weight',
      },
      {
        name: 'lowStockLimit',
        label: 'Low-stock limit',
        type: 'decimal',
        hint: 'Optional, for finished stock',
      },
      {
        name: 'isPrepared',
        label: 'Prepared item',
        type: 'checkbox',
        description: 'Made by a recipe and used in other recipes',
      },
    ],
    toForm: (r) => ({
      code: r?.code ?? '',
      name: r?.name ?? '',
      categoryId: r?.category.id ?? '',
      sectionId: r?.section.id ?? '',
      unitId: r?.unit.id ?? '',
      weightPerUnitKg: r?.weightPerUnitKg ?? '',
      lowStockLimit: r?.lowStockLimit ?? '',
      isPrepared: r?.isPrepared ?? false,
    }),
  }),
  'extra-cost-types': defineConfig<ExtraCostTypeDto>({
    resource: 'extra-cost-types',
    title: 'Extra cost types',
    singular: 'extra cost type',
    description: 'Non-material costs added to production: gas, electricity, labour, packaging.',
    columns: [
      { key: 'name', header: 'Name', render: (r) => strong(r.name) },
      { key: 'method', header: 'Charged as', render: (r) => CHARGE_METHOD_LABELS[r.chargeMethod] },
      {
        key: 'value',
        header: 'Default',
        className: 'text-right',
        render: (r) =>
          r.chargeMethod === 'percent_of_material'
            ? `${Number(r.defaultValue)}%`
            : formatMoney(r.defaultValue),
      },
      {
        key: 'sections',
        header: 'Sections',
        render: (r) => (r.sections.length ? r.sections.map((s) => s.name).join(', ') : 'All'),
      },
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      {
        name: 'chargeMethod',
        label: 'Charged as',
        type: 'select',
        required: true,
        options: CHARGE_METHODS.map((m) => ({ value: m, label: CHARGE_METHOD_LABELS[m] })),
      },
      {
        name: 'defaultValue',
        label: 'Default value',
        type: 'decimal',
        hint: '৳ per batch, percent, or ৳ per month',
      },
      {
        name: 'sectionIds',
        label: 'Applies to sections',
        type: 'multi',
        lookup: 'sections',
        hint: 'Leave empty for all sections',
        wide: true,
      },
    ],
    toForm: (r) => ({
      name: r?.name ?? '',
      chargeMethod: r?.chargeMethod ?? '',
      defaultValue: r?.defaultValue ?? '0',
      sectionIds: r?.sections.map((s) => s.id) ?? [],
    }),
  }),
  'leftover-actions': defineConfig<LeftoverActionDto>({
    resource: 'leftover-actions',
    title: 'Leftover actions',
    singular: 'leftover action',
    description: 'What staff can choose for unsold food at the end of the day.',
    columns: [
      { key: 'name', header: 'Name', render: (r) => strong(r.name) },
      { key: 'effect', header: 'Effect', render: (r) => LEFTOVER_EFFECT_LABELS[r.effect] },
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      {
        name: 'effect',
        label: 'Effect on stock',
        type: 'select',
        required: true,
        options: LEFTOVER_EFFECTS.map((e) => ({ value: e, label: LEFTOVER_EFFECT_LABELS[e] })),
      },
    ],
    toForm: (r) => ({ name: r?.name ?? '', effect: r?.effect ?? '' }),
  }),
  'adjustment-reasons': defineConfig<AdjustmentReasonDto>({
    resource: 'adjustment-reasons',
    title: 'Damage & adjustment reasons',
    singular: 'reason',
    description: 'Reasons staff pick when recording damage or a stock-count difference.',
    columns: [
      { key: 'name', header: 'Name', render: (r) => strong(r.name) },
      {
        key: 'applies',
        header: 'Used for',
        render: (r) => ({ damage: 'Damage', count: 'Stock count', both: 'Both' })[r.appliesTo],
      },
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      {
        name: 'appliesTo',
        label: 'Used for',
        type: 'select',
        required: true,
        options: [
          { value: 'damage', label: 'Damage' },
          { value: 'count', label: 'Stock count' },
          { value: 'both', label: 'Both' },
        ],
      },
    ],
    toForm: (r) => ({ name: r?.name ?? '', appliesTo: r?.appliesTo ?? 'both' }),
  }),
};
