import {
  CHARGE_METHOD_LABELS,
  LEFTOVER_EFFECT_LABELS,
  MASTER_RESOURCES,
  masterUpdateSchema,
  type MasterResourceKey,
} from '@jb/contracts';
import type { Db } from '../../lib/prisma';
import { AppError } from '../../utils/AppError';
import type { Delegate, ExcelColumn, Input, ResourceDef, Row } from './resource';

// ───────── helpers ─────────

const d = (c: Db, model: keyof Db) => c[model] as unknown as Delegate;
const num = (v: { toFixed(): string } | null | undefined) =>
  v === null || v === undefined ? null : v.toFixed();
const base = (r: Row) => ({
  id: r.id as string,
  active: r.active as boolean,
  createdAt: (r.createdAt as Date).toISOString(),
  updatedAt: (r.updatedAt as Date).toISOString(),
});
const ref = (r: Row | null | undefined) =>
  r ? { id: r.id as string, name: r.name as string } : null;
const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

/** Keeps only the keys present in `input` (so updates touch only what was sent). */
const pick = (input: Input, keys: string[]): Row =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));

/** FR-SET-13 companion: references used by new records must exist and be switched on. */
const requireActive = async (c: Db, model: keyof Db, id: unknown, label: string) => {
  if (typeof id !== 'string') return null;
  const row = await d(c, model).findUnique({ where: { id } });
  if (!row) throw AppError.badRequest(`${label} not found`, 'INVALID_REFERENCE');
  if (!row.active)
    throw AppError.badRequest(`${label} "${row.name}" is switched off`, 'INACTIVE_REFERENCE');
  return row;
};

const requireAllActive = async (c: Db, model: keyof Db, ids: unknown, label: string) => {
  if (!Array.isArray(ids) || ids.length === 0) return [] as Row[];
  const rows = await d(c, model).findMany({ where: { id: { in: ids } } });
  if (rows.length !== new Set(ids).size)
    throw AppError.badRequest(`Some ${label} were not found`, 'INVALID_REFERENCE');
  const off = rows.filter((r) => !r.active);
  if (off.length) {
    throw AppError.badRequest(
      `${label} switched off: ${off.map((r) => r.name ?? r.symbol).join(', ')}`,
      'INACTIVE_REFERENCE',
    );
  }
  return rows;
};

/** Replaces a many-to-many link set on update, creates it on create. */
const links = (ids: unknown, mode: 'create' | 'update', field: string) => {
  if (!Array.isArray(ids)) return undefined;
  const create = ids.map((id) => ({ [field]: id }));
  return mode === 'create' ? { create } : { deleteMany: {}, create };
};

const schemas = (key: MasterResourceKey) => ({
  createSchema: MASTER_RESOURCES[key].create as unknown as ResourceDef['createSchema'],
  updateSchema: masterUpdateSchema(key) as unknown as ResourceDef['updateSchema'],
});

const activeCol: ExcelColumn = {
  header: 'Active',
  field: 'active',
  kind: 'bool',
  example: 'Yes',
  note: 'Yes or No',
  get: (r) => yesNo(r.active),
};

// ───────── simple named lists ─────────

const named = (
  key: MasterResourceKey,
  model: keyof Db,
  entity: string,
  label: string,
  example: string,
): ResourceDef => ({
  key,
  entity,
  label,
  module: 'masterData',
  delegate: (c) => d(c, model),
  orderBy: { name: 'asc' },
  searchFields: ['name'],
  unique: [{ field: 'name', label: 'name' }],
  ...schemas(key),
  toDto: (r) => ({ ...base(r), name: r.name }),
  toData: (i) => pick(i, ['name', 'active']),
  excel: [
    { header: 'Name', field: 'name', required: true, example, get: (r) => r.name },
    activeCol,
  ],
});

// ───────── organisation (FR-SET-01) ─────────

const branches: ResourceDef = {
  key: 'branches',
  entity: 'branch',
  label: 'Branch',
  module: 'settings',
  delegate: (c) => d(c, 'branch'),
  orderBy: { name: 'asc' },
  searchFields: ['code', 'name'],
  unique: [{ field: 'code', label: 'code' }],
  ...schemas('branches'),
  toDto: (r) => ({ ...base(r), code: r.code, name: r.name }),
  toData: (i) => pick(i, ['code', 'name', 'active']),
  excel: [
    { header: 'Code', field: 'code', required: true, example: 'MAIN', get: (r) => r.code },
    { header: 'Name', field: 'name', required: true, example: 'Main branch', get: (r) => r.name },
    activeCol,
  ],
};

const branchUnit = (
  key: 'stores' | 'kitchens',
  model: 'store' | 'kitchen',
  label: string,
): ResourceDef => ({
  key,
  entity: model,
  label,
  module: 'settings',
  delegate: (c) => d(c, model),
  include: { branch: true },
  orderBy: { name: 'asc' },
  searchFields: ['code', 'name'],
  unique: [{ field: 'code', label: 'code' }],
  ...schemas(key),
  toDto: (r) => ({ ...base(r), code: r.code, name: r.name, branch: ref(r.branch) }),
  toData: (i) => pick(i, ['code', 'name', 'branchId', 'active']),
  toInput: (r) => ({ branchId: r.branchId }),
  validate: async (c, m, existing) => {
    if (!existing || m.branchId !== existing.branchId)
      await requireActive(c, 'branch', m.branchId, 'Branch');
  },
  excel: [
    {
      header: 'Code',
      field: 'code',
      required: true,
      example: model === 'store' ? 'MAIN-STORE' : 'MAIN-KITCHEN',
      get: (r) => r.code,
    },
    { header: 'Name', field: 'name', required: true, example: `Main ${model}`, get: (r) => r.name },
    {
      header: 'Branch',
      field: 'branchId',
      required: true,
      kind: 'lookup',
      lookup: 'branch',
      example: 'MAIN',
      note: 'Branch code or name',
      get: (r) => r.branch?.name,
    },
    activeCol,
  ],
});

// ───────── units (FR-SET-03) ─────────

const units: ResourceDef = {
  key: 'units',
  entity: 'unit',
  label: 'Unit',
  module: 'masterData',
  delegate: (c) => d(c, 'unit'),
  orderBy: [{ dimension: 'asc' }, { factor: 'asc' }],
  searchFields: ['name', 'symbol'],
  unique: [
    { field: 'symbol', label: 'symbol' },
    { field: 'name', label: 'name' },
  ],
  ...schemas('units'),
  toDto: (r) => ({
    ...base(r),
    name: r.name,
    symbol: r.symbol,
    dimension: r.dimension,
    factor: num(r.factor),
  }),
  toData: (i) => pick(i, ['name', 'symbol', 'dimension', 'factor', 'active']),
  validate: async (c, m, existing) => {
    // BR-02: a unit already used by materials or items cannot change dimension.
    if (existing && m.dimension !== existing.dimension) {
      const used =
        (await c.material.count({
          where: {
            OR: [{ baseUnitId: existing.id }, { purchaseUnits: { some: { unitId: existing.id } } }],
          },
        })) + (await c.foodItem.count({ where: { unitId: existing.id } }));
      if (used > 0)
        throw AppError.conflict(
          'This unit is in use, so its dimension cannot change',
          'UNIT_IN_USE',
        );
    }
  },
  excel: [
    { header: 'Name', field: 'name', required: true, example: 'Kilogram', get: (r) => r.name },
    { header: 'Symbol', field: 'symbol', required: true, example: 'kg', get: (r) => r.symbol },
    {
      header: 'Dimension',
      field: 'dimension',
      required: true,
      example: 'weight',
      note: 'weight, volume or count',
      get: (r) => r.dimension,
    },
    {
      header: 'Factor',
      field: 'factor',
      required: true,
      example: 1,
      note: 'Base units in one of this unit: kg = 1, g = 0.001, dozen = 12',
      get: (r) => r.factor,
    },
    activeCol,
  ],
};

// ───────── materials (FR-SET-05) ─────────

const materials: ResourceDef = {
  key: 'materials',
  entity: 'material',
  label: 'Material',
  module: 'masterData',
  delegate: (c) => d(c, 'material'),
  include: { category: true, baseUnit: true, purchaseUnits: { include: { unit: true } } },
  orderBy: { code: 'asc' },
  searchFields: ['code', 'name'],
  unique: [{ field: 'code', label: 'code' }],
  ...schemas('materials'),
  toDto: (r) => ({
    ...base(r),
    code: r.code,
    name: r.name,
    category: ref(r.category),
    baseUnit: {
      id: r.baseUnit.id,
      name: r.baseUnit.name,
      symbol: r.baseUnit.symbol,
      dimension: r.baseUnit.dimension,
    },
    purchaseUnits: (r.purchaseUnits as Row[]).map((p) => ({
      id: p.unit.id,
      symbol: p.unit.symbol,
    })),
    standardPrice: num(r.standardPrice),
    lowStockLimit: num(r.lowStockLimit),
    isReusable: r.isReusable,
    countToWeightFactor: num(r.countToWeightFactor),
  }),
  toData: (i, mode) => ({
    ...pick(i, [
      'code',
      'name',
      'categoryId',
      'baseUnitId',
      'standardPrice',
      'lowStockLimit',
      'isReusable',
      'countToWeightFactor',
      'active',
    ]),
    ...(i.purchaseUnitIds !== undefined
      ? { purchaseUnits: links(i.purchaseUnitIds, mode, 'unitId') }
      : {}),
  }),
  toInput: (r) => ({
    categoryId: r.categoryId,
    baseUnitId: r.baseUnitId,
    purchaseUnitIds: (r.purchaseUnits as Row[]).map((p) => p.unitId),
    countToWeightFactor: num(r.countToWeightFactor),
  }),
  validate: async (c, m, existing) => {
    if (!existing || m.categoryId !== existing.categoryId)
      await requireActive(c, 'materialCategory', m.categoryId, 'Category');
    const baseUnit =
      existing && m.baseUnitId === existing.baseUnitId
        ? existing.baseUnit
        : await requireActive(c, 'unit', m.baseUnitId, 'Base unit');
    const purchase = await d(c, 'unit').findMany({
      where: { id: { in: (m.purchaseUnitIds as string[]) ?? [] } },
    });
    if (purchase.length !== new Set((m.purchaseUnitIds as string[]) ?? []).size) {
      throw AppError.badRequest('Some purchase units were not found', 'INVALID_REFERENCE');
    }
    // BR-02: purchase units must convert to the base unit.
    const hasFactor =
      m.countToWeightFactor !== null &&
      m.countToWeightFactor !== undefined &&
      Number(m.countToWeightFactor) > 0;
    for (const u of purchase) {
      if (u.dimension === baseUnit.dimension) continue;
      const pair = new Set([u.dimension, baseUnit.dimension]);
      if (pair.has('count') && pair.has('weight') && hasFactor) continue;
      throw AppError.badRequest(
        `Purchase unit "${u.symbol}" (${u.dimension}) cannot convert to base unit "${baseUnit.symbol}" (${baseUnit.dimension})` +
          (pair.has('count') && pair.has('weight') ? '. Set kg per piece first' : ''),
        'UNIT_DIMENSION_MISMATCH',
      );
    }
  },
  excel: [
    { header: 'Code', field: 'code', required: true, example: 'FLOUR', get: (r) => r.code },
    { header: 'Name', field: 'name', required: true, example: 'Flour (maida)', get: (r) => r.name },
    {
      header: 'Category',
      field: 'categoryId',
      required: true,
      kind: 'lookup',
      lookup: 'materialCategory',
      example: 'Dry goods',
      get: (r) => r.category?.name,
    },
    {
      header: 'Base unit',
      field: 'baseUnitId',
      required: true,
      kind: 'lookup',
      lookup: 'unit',
      example: 'kg',
      note: 'Unit symbol or name',
      get: (r) => r.baseUnit?.symbol,
    },
    {
      header: 'Purchase units',
      field: 'purchaseUnitIds',
      kind: 'lookupList',
      lookup: 'unit',
      example: 'kg, g',
      note: 'Comma-separated unit symbols',
      get: (r) => r.purchaseUnits.map((u: Row) => u.symbol).join(', '),
    },
    {
      header: 'Standard price',
      field: 'standardPrice',
      example: 60,
      note: 'Price per base unit (৳)',
      get: (r) => r.standardPrice,
    },
    {
      header: 'Low-stock limit',
      field: 'lowStockLimit',
      example: 25,
      note: 'In base units',
      get: (r) => r.lowStockLimit,
    },
    {
      header: 'Reusable',
      field: 'isReusable',
      kind: 'bool',
      example: 'No',
      note: 'Yes for frying oil and similar',
      get: (r) => yesNo(r.isReusable),
    },
    {
      header: 'Kg per piece',
      field: 'countToWeightFactor',
      example: '',
      note: 'Only for items bought by count and used by weight (eggs)',
      get: (r) => r.countToWeightFactor,
    },
    activeCol,
  ],
};

// ───────── suppliers (FR-SET-06) ─────────

const suppliers: ResourceDef = {
  key: 'suppliers',
  entity: 'supplier',
  label: 'Supplier',
  module: 'masterData',
  delegate: (c) => d(c, 'supplier'),
  include: { materials: { include: { material: true } } },
  orderBy: { name: 'asc' },
  searchFields: ['name', 'contactPerson', 'phone'],
  unique: [{ field: 'name', label: 'name' }],
  ...schemas('suppliers'),
  toDto: (r) => ({
    ...base(r),
    name: r.name,
    contactPerson: r.contactPerson,
    phone: r.phone,
    email: r.email,
    address: r.address,
    materials: (r.materials as Row[]).map((m) => ({
      id: m.material.id,
      code: m.material.code,
      name: m.material.name,
    })),
  }),
  toData: (i, mode) => ({
    ...pick(i, ['name', 'contactPerson', 'phone', 'email', 'address', 'active']),
    ...(i.materialIds !== undefined ? { materials: links(i.materialIds, mode, 'materialId') } : {}),
  }),
  validate: async (c, m, existing) => {
    if (!existing || m.materialIds !== undefined)
      await requireAllActive(c, 'material', m.materialIds, 'materials');
  },
  excel: [
    {
      header: 'Name',
      field: 'name',
      required: true,
      example: 'Rahman Traders',
      get: (r) => r.name,
    },
    {
      header: 'Contact person',
      field: 'contactPerson',
      example: 'Mr. Rahman',
      get: (r) => r.contactPerson,
    },
    { header: 'Phone', field: 'phone', example: '01700000000', get: (r) => r.phone },
    { header: 'Email', field: 'email', example: '', get: (r) => r.email },
    { header: 'Address', field: 'address', example: 'Kawran Bazar, Dhaka', get: (r) => r.address },
    {
      header: 'Materials',
      field: 'materialIds',
      kind: 'lookupList',
      lookup: 'material',
      example: 'FLOUR',
      note: 'Comma-separated material codes',
      get: (r) => r.materials.map((m: Row) => m.code).join(', '),
    },
    activeCol,
  ],
};

// ───────── food items (FR-SET-07) ─────────

const foodItems: ResourceDef = {
  key: 'food-items',
  entity: 'food_item',
  label: 'Food item',
  module: 'masterData',
  delegate: (c) => d(c, 'foodItem'),
  include: { category: true, section: true, unit: true },
  orderBy: { code: 'asc' },
  searchFields: ['code', 'name'],
  unique: [{ field: 'code', label: 'code' }],
  ...schemas('food-items'),
  toDto: (r) => ({
    ...base(r),
    code: r.code,
    name: r.name,
    category: ref(r.category),
    section: ref(r.section),
    unit: { id: r.unit.id, name: r.unit.name, symbol: r.unit.symbol },
    weightPerUnitKg: num(r.weightPerUnitKg),
    isPrepared: r.isPrepared,
    lowStockLimit: num(r.lowStockLimit),
  }),
  toData: (i) =>
    pick(i, [
      'code',
      'name',
      'categoryId',
      'sectionId',
      'unitId',
      'weightPerUnitKg',
      'isPrepared',
      'lowStockLimit',
      'active',
    ]),
  toInput: (r) => ({ categoryId: r.categoryId, sectionId: r.sectionId, unitId: r.unitId }),
  validate: async (c, m, existing) => {
    if (!existing || m.categoryId !== existing.categoryId)
      await requireActive(c, 'itemCategory', m.categoryId, 'Category');
    if (!existing || m.sectionId !== existing.sectionId)
      await requireActive(c, 'section', m.sectionId, 'Section');
    if (!existing || m.unitId !== existing.unitId) await requireActive(c, 'unit', m.unitId, 'Unit');
  },
  excel: [
    { header: 'Code', field: 'code', required: true, example: 'CB-01', get: (r) => r.code },
    {
      header: 'Name',
      field: 'name',
      required: true,
      example: 'Chicken Burger',
      get: (r) => r.name,
    },
    {
      header: 'Category',
      field: 'categoryId',
      required: true,
      kind: 'lookup',
      lookup: 'itemCategory',
      example: 'Burgers',
      get: (r) => r.category?.name,
    },
    {
      header: 'Section',
      field: 'sectionId',
      required: true,
      kind: 'lookup',
      lookup: 'section',
      example: 'Restaurant',
      get: (r) => r.section?.name,
    },
    {
      header: 'Unit',
      field: 'unitId',
      required: true,
      kind: 'lookup',
      lookup: 'unit',
      example: 'pc',
      note: 'Unit symbol or name',
      get: (r) => r.unit?.symbol,
    },
    {
      header: 'Weight per unit (kg)',
      field: 'weightPerUnitKg',
      example: 0.25,
      note: 'Used to split frying-oil cost',
      get: (r) => r.weightPerUnitKg,
    },
    {
      header: 'Prepared item',
      field: 'isPrepared',
      kind: 'bool',
      example: 'No',
      note: 'Yes for dough, sauce and other items used in recipes',
      get: (r) => yesNo(r.isPrepared),
    },
    { header: 'Low-stock limit', field: 'lowStockLimit', example: '', get: (r) => r.lowStockLimit },
    activeCol,
  ],
};

// ───────── extra cost types (FR-SET-08) ─────────

const extraCostTypes: ResourceDef = {
  key: 'extra-cost-types',
  entity: 'extra_cost_type',
  label: 'Extra cost type',
  module: 'masterData',
  delegate: (c) => d(c, 'extraCostType'),
  include: { sections: { include: { section: true } } },
  orderBy: { name: 'asc' },
  searchFields: ['name'],
  unique: [{ field: 'name', label: 'name' }],
  ...schemas('extra-cost-types'),
  toDto: (r) => ({
    ...base(r),
    name: r.name,
    chargeMethod: r.chargeMethod,
    defaultValue: num(r.defaultValue),
    sections: (r.sections as Row[]).map((s) => ref(s.section)),
  }),
  toData: (i, mode) => ({
    ...pick(i, ['name', 'chargeMethod', 'defaultValue', 'active']),
    ...(i.sectionIds !== undefined ? { sections: links(i.sectionIds, mode, 'sectionId') } : {}),
  }),
  validate: async (c, m, existing) => {
    if (!existing || m.sectionIds !== undefined)
      await requireAllActive(c, 'section', m.sectionIds, 'sections');
  },
  excel: [
    { header: 'Name', field: 'name', required: true, example: 'Gas', get: (r) => r.name },
    {
      header: 'Charge method',
      field: 'chargeMethod',
      required: true,
      example: 'fixed_per_batch',
      note: Object.entries(CHARGE_METHOD_LABELS)
        .map(([k, v]) => `${k} = ${v}`)
        .join('; '),
      get: (r) => r.chargeMethod,
    },
    {
      header: 'Default value',
      field: 'defaultValue',
      example: 50,
      note: '৳ per batch, percent, or ৳ per month',
      get: (r) => r.defaultValue,
    },
    {
      header: 'Sections',
      field: 'sectionIds',
      kind: 'lookupList',
      lookup: 'section',
      example: 'Restaurant, Bakery',
      note: 'Comma-separated; empty = all sections',
      get: (r) => r.sections.map((s: Row) => s.name).join(', '),
    },
    activeCol,
  ],
};

// ───────── leftover actions and reasons (FR-SET-09, 10) ─────────

const leftoverActions: ResourceDef = {
  ...named(
    'leftover-actions',
    'leftoverAction',
    'leftover_action',
    'Leftover action',
    'Keep for tomorrow',
  ),
  ...schemas('leftover-actions'),
  toDto: (r) => ({ ...base(r), name: r.name, effect: r.effect }),
  toData: (i) => pick(i, ['name', 'effect', 'active']),
  excel: [
    {
      header: 'Name',
      field: 'name',
      required: true,
      example: 'Keep for tomorrow',
      get: (r) => r.name,
    },
    {
      header: 'Effect',
      field: 'effect',
      required: true,
      example: 'keep_in_stock',
      note: Object.entries(LEFTOVER_EFFECT_LABELS)
        .map(([k, v]) => `${k} = ${v}`)
        .join('; '),
      get: (r) => r.effect,
    },
    activeCol,
  ],
};

const adjustmentReasons: ResourceDef = {
  ...named('adjustment-reasons', 'adjustmentReason', 'adjustment_reason', 'Reason', 'Spoiled'),
  ...schemas('adjustment-reasons'),
  toDto: (r) => ({ ...base(r), name: r.name, appliesTo: r.appliesTo }),
  toData: (i) => pick(i, ['name', 'appliesTo', 'active']),
  excel: [
    { header: 'Name', field: 'name', required: true, example: 'Spoiled', get: (r) => r.name },
    {
      header: 'Applies to',
      field: 'appliesTo',
      example: 'damage',
      note: 'damage, count or both',
      get: (r) => r.appliesTo,
    },
    activeCol,
  ],
};

export const RESOURCES: ResourceDef[] = [
  branches,
  branchUnit('stores', 'store', 'Store'),
  branchUnit('kitchens', 'kitchen', 'Kitchen'),
  named('sections', 'section', 'section', 'Section', 'Bakery'),
  units,
  named(
    'material-categories',
    'materialCategory',
    'material_category',
    'Material category',
    'Dry goods',
  ),
  named('item-categories', 'itemCategory', 'item_category', 'Food item category', 'Burgers'),
  materials,
  suppliers,
  foodItems,
  extraCostTypes,
  leftoverActions,
  adjustmentReasons,
];
