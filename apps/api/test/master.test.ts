import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { db } from '../src/lib/prisma';
import { api, bearer, createUser, loginAs, resetDb } from './helpers';

let admin: string;
let ids: { kg: string; g: string; L: string; pc: string; dryGoods: string; oil: string };

const M = '/api/v1/master';

const flour = () => ({
  code: 'flour',
  name: 'Flour (maida)',
  categoryId: ids.dryGoods,
  baseUnitId: ids.kg,
  purchaseUnitIds: [ids.kg, ids.g],
  standardPrice: '60',
  lowStockLimit: '25',
});

const xlsx = async (headers: string[], rows: (string | number)[][]) => {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Data');
  sheet.addRow(headers);
  rows.forEach((r) => sheet.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
};

/** supertest buffers unknown content types as text; collect the xlsx bytes instead. */
const binary = (res: unknown, cb: (err: Error | null, body: Buffer) => void) => {
  const stream = res as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  stream.on('end', () => cb(null, Buffer.concat(chunks)));
};

const upload = (path: string, file: Buffer) =>
  api().post(path).set(bearer(admin)).set('Content-Type', 'application/octet-stream').send(file);

beforeEach(async () => {
  await resetDb();
  await createUser('admin');
  admin = (await loginAs('admin')).token;
  const unit = async (symbol: string) =>
    (await db().unit.findUniqueOrThrow({ where: { symbol } })).id;
  const cat = async (name: string) =>
    (await db().materialCategory.findUniqueOrThrow({ where: { name } })).id;
  ids = {
    kg: await unit('kg'),
    g: await unit('g'),
    L: await unit('L'),
    pc: await unit('pc'),
    dryGoods: await cat('Dry goods'),
    oil: await cat('Oil'),
  };
});

describe('seeded defaults', () => {
  it('has units, sections and leftover actions ready to use', async () => {
    const units = await api().get(`${M}/units?all=true`).set(bearer(admin));
    expect(units.body.data.map((u: { symbol: string }) => u.symbol).sort()).toEqual([
      'L',
      'dozen',
      'g',
      'kg',
      'ml',
      'pc',
    ]);
    const sections = await api().get(`${M}/sections?all=true`).set(bearer(admin));
    expect(sections.body.data.map((s: { name: string }) => s.name).sort()).toEqual([
      'Bakery',
      'Catering',
      'Frozen Food',
      'Restaurant',
    ]);
    const actions = await api().get(`${M}/leftover-actions?all=true`).set(bearer(admin));
    expect(actions.body.data.map((a: { effect: string }) => a.effect).sort()).toEqual([
      'convert_to_item',
      'keep_in_stock',
      'staff_meal',
      'waste',
    ]);
  });
});

describe('permissions (SRS 4.12)', () => {
  it('manager creates master data; store keeper only views; kitchen staff has no access', async () => {
    await createUser('boss', SYSTEM_ROLES.manager);
    await createUser('store', SYSTEM_ROLES.storeKeeper);
    await createUser('cook', SYSTEM_ROLES.kitchenStaff);
    const boss = (await loginAs('boss')).token;
    const store = (await loginAs('store')).token;
    const cook = (await loginAs('cook')).token;

    expect((await api().post(`${M}/materials`).set(bearer(boss)).send(flour())).status).toBe(201);
    expect((await api().get(`${M}/materials`).set(bearer(store))).status).toBe(200);
    expect((await api().post(`${M}/sections`).set(bearer(store)).send({ name: 'X' })).status).toBe(
      403,
    );
    expect((await api().get(`${M}/materials`).set(bearer(cook))).status).toBe(403);
  });

  it('branches, stores, kitchens and settings are Admin-only', async () => {
    await createUser('boss', SYSTEM_ROLES.manager);
    const boss = (await loginAs('boss')).token;
    expect((await api().get(`${M}/branches`).set(bearer(boss))).status).toBe(403);
    expect((await api().get('/api/v1/settings').set(bearer(boss))).status).toBe(403);
    expect((await api().get(`${M}/branches`).set(bearer(admin))).status).toBe(200);
  });

  it('only the Admin may delete', async () => {
    await createUser('boss', SYSTEM_ROLES.manager);
    const boss = (await loginAs('boss')).token;
    const created = await api().post(`${M}/sections`).set(bearer(boss)).send({ name: 'Pastry' });
    expect(
      (await api().delete(`${M}/sections/${created.body.data.id}`).set(bearer(boss))).status,
    ).toBe(403);
  });
});

describe('materials (FR-SET-05, BR-02)', () => {
  it('creates a material with an upper-case code and rejects duplicates case-insensitively', async () => {
    const res = await api().post(`${M}/materials`).set(bearer(admin)).send(flour());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      code: 'FLOUR',
      standardPrice: '60',
      lowStockLimit: '25',
      baseUnit: { symbol: 'kg' },
      category: { name: 'Dry goods' },
    });
    expect(res.body.data.purchaseUnits.map((u: { symbol: string }) => u.symbol).sort()).toEqual([
      'g',
      'kg',
    ]);

    const dup = await api()
      .post(`${M}/materials`)
      .set(bearer(admin))
      .send({ ...flour(), code: 'Flour' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toMatch(/code already exists/);
  });

  it('rejects purchase units that cannot convert to the base unit', async () => {
    const litre = await api()
      .post(`${M}/materials`)
      .set(bearer(admin))
      .send({ ...flour(), purchaseUnitIds: [ids.L] });
    expect(litre.status).toBe(400);
    expect(litre.body.code).toBe('UNIT_DIMENSION_MISMATCH');

    const eggs = { ...flour(), code: 'EGG', name: 'Egg', purchaseUnitIds: [ids.pc] };
    const noFactor = await api().post(`${M}/materials`).set(bearer(admin)).send(eggs);
    expect(noFactor.status).toBe(400);
    expect(noFactor.body.message).toMatch(/kg per piece/);
    const withFactor = await api()
      .post(`${M}/materials`)
      .set(bearer(admin))
      .send({ ...eggs, countToWeightFactor: '0.05' });
    expect(withFactor.status).toBe(201);
  });

  it('validates numbers and required references with field errors', async () => {
    const res = await api().post(`${M}/materials`).set(bearer(admin)).send({
      code: 'X',
      name: 'X',
      categoryId: '',
      baseUnitId: ids.kg,
      standardPrice: '-5',
      lowStockLimit: '1.23456',
    });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e: { path: string }) => e.path).sort()).toEqual([
      'categoryId',
      'lowStockLimit',
      'standardPrice',
    ]);
  });

  it('refuses switched-off categories for new records', async () => {
    await db().materialCategory.update({ where: { id: ids.dryGoods }, data: { active: false } });
    const res = await api().post(`${M}/materials`).set(bearer(admin)).send(flour());
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INACTIVE_REFERENCE');
  });

  it('updates part of a record, keeps the rest, and audits old and new values', async () => {
    const { body } = await api().post(`${M}/materials`).set(bearer(admin)).send(flour());
    const res = await api()
      .patch(`${M}/materials/${body.data.id}`)
      .set(bearer(admin))
      .send({ lowStockLimit: '30' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ lowStockLimit: '30', standardPrice: '60' });
    expect(res.body.data.purchaseUnits).toHaveLength(2);
    const audit = await db().auditLog.findFirstOrThrow({
      where: { entity: 'material', action: 'update' },
    });
    expect(audit.oldValue).toMatchObject({ lowStockLimit: '25' });
    expect(audit.newValue).toMatchObject({ lowStockLimit: '30' });
  });
});

describe('deactivate, not delete (FR-SET-13)', () => {
  it('switched-off rows drop out of pickers but stay listed', async () => {
    const { body } = await api().post(`${M}/materials`).set(bearer(admin)).send(flour());
    await api().patch(`${M}/materials/${body.data.id}`).set(bearer(admin)).send({ active: false });
    expect(
      (await api().get(`${M}/materials?all=true&active=true`).set(bearer(admin))).body.data,
    ).toHaveLength(0);
    expect((await api().get(`${M}/materials`).set(bearer(admin))).body.data).toHaveLength(1);
    expect(await db().auditLog.count({ where: { entity: 'material', action: 'deactivate' } })).toBe(
      1,
    );
  });

  it('deletes unused rows and refuses rows other records use', async () => {
    expect((await api().post(`${M}/materials`).set(bearer(admin)).send(flour())).status).toBe(201);
    const del = await api().delete(`${M}/units/${ids.kg}`).set(bearer(admin));
    expect(del.status).toBe(409);
    expect(del.body.code).toBe('IN_USE');

    const s = await api().post(`${M}/sections`).set(bearer(admin)).send({ name: 'Pastry' });
    expect((await api().delete(`${M}/sections/${s.body.data.id}`).set(bearer(admin))).status).toBe(
      200,
    );
  });

  it('a unit in use cannot change dimension', async () => {
    await api().post(`${M}/materials`).set(bearer(admin)).send(flour());
    const res = await api()
      .patch(`${M}/units/${ids.kg}`)
      .set(bearer(admin))
      .send({ dimension: 'volume' });
    expect(res.status).toBe(409);
  });
});

describe('Excel import and export (FR-SET-12)', () => {
  it('downloads a template as .xlsx with a "How to fill" sheet', async () => {
    const res = await api()
      .get(`${M}/materials/template`)
      .set(bearer(admin))
      .buffer(true)
      .parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Material', 'How to fill']);
    expect(wb.worksheets[0]!.getRow(1).getCell(1).value).toBe('Code');
  });

  it('round-trips: an export imports back as updates with no errors', async () => {
    await api().post(`${M}/materials`).set(bearer(admin)).send(flour());
    const exported = await api()
      .get(`${M}/materials/export`)
      .set(bearer(admin))
      .buffer(true)
      .parse(binary);
    const res = await upload(`${M}/materials/import?dryRun=true`, exported.body);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ rows: 1, created: 0, updated: 1, errors: [] });
  });

  it('previews, reports row-level errors, then imports only the valid rows', async () => {
    const file = await xlsx(
      ['Code', 'Name', 'Category', 'Base unit', 'Purchase units', 'Standard price', 'Reusable'],
      [
        ['FLOUR', 'Flour', 'Dry goods', 'kg', 'kg, g', 60, 'No'],
        ['OIL', 'Soybean oil', 'Oil', 'L', 'L', 185, 'Yes'],
        ['SUGAR', 'Sugar', 'Sweets', 'kg', '', 'abc', 'No'],
        ['flour', 'Flour again', 'Dry goods', 'kg', '', 60, 'No'],
        ['RICE', 'Rice', 'Dry goods', 'kg', 'L', 80, 'maybe'],
      ],
    );

    const preview = await upload(`${M}/materials/import?dryRun=true`, file);
    expect(preview.status).toBe(200);
    expect(preview.body.data).toMatchObject({ dryRun: true, rows: 5, created: 2, updated: 0 });
    const errorsByRow = Object.fromEntries(
      preview.body.data.errors.map((e: { row: number; messages: string[] }) => [
        e.row,
        e.messages.join(' | '),
      ]),
    );
    expect(Object.keys(errorsByRow)).toEqual(['4', '5', '6']);
    expect(errorsByRow[4]).toMatch(/Category: "Sweets" not found/);
    expect(errorsByRow[4]).toMatch(/Standard price/);
    expect(errorsByRow[5]).toMatch(/also used on row 2/);
    expect(errorsByRow[6]).toMatch(/Reusable: use Yes or No/);
    expect(await db().material.count()).toBe(0);

    const real = await upload(`${M}/materials/import?dryRun=false`, file);
    expect(real.body.data).toMatchObject({ dryRun: false, created: 2 });
    const oil = await db().material.findUniqueOrThrow({ where: { code: 'OIL' } });
    expect(oil.isReusable).toBe(true);
    expect(await db().auditLog.count({ where: { entity: 'material', action: 'create' } })).toBe(2);
  });

  it('rejects files that are not xlsx or lack required columns', async () => {
    const junk = await upload(`${M}/materials/import`, Buffer.from('not a spreadsheet'));
    expect(junk.status).toBe(400);
    const missing = await upload(
      `${M}/materials/import`,
      await xlsx(['Code', 'Name'], [['A', 'B']]),
    );
    expect(missing.status).toBe(400);
    expect(missing.body.message).toMatch(/Missing columns: Category, Base unit/);
  });
});

describe('other lists', () => {
  it('food items, suppliers and extra cost types link to their references', async () => {
    const mat = await api().post(`${M}/materials`).set(bearer(admin)).send(flour());
    const cat = await api()
      .post(`${M}/item-categories`)
      .set(bearer(admin))
      .send({ name: 'Burgers' });
    const restaurant = await db().section.findUniqueOrThrow({ where: { name: 'Restaurant' } });

    const item = await api().post(`${M}/food-items`).set(bearer(admin)).send({
      code: 'cb-01',
      name: 'Chicken Burger',
      categoryId: cat.body.data.id,
      sectionId: restaurant.id,
      unitId: ids.pc,
      weightPerUnitKg: '0.25',
    });
    expect(item.status).toBe(201);
    expect(item.body.data).toMatchObject({
      code: 'CB-01',
      weightPerUnitKg: '0.25',
      section: { name: 'Restaurant' },
    });

    const sup = await api()
      .post(`${M}/suppliers`)
      .set(bearer(admin))
      .send({
        name: 'Rahman Traders',
        phone: '01700000000',
        email: '',
        materialIds: [mat.body.data.id],
      });
    expect(sup.status).toBe(201);
    expect(sup.body.data.email).toBeNull();
    expect(sup.body.data.materials[0].code).toBe('FLOUR');

    const gas = await api()
      .post(`${M}/extra-cost-types`)
      .set(bearer(admin))
      .send({
        name: 'Gas',
        chargeMethod: 'fixed_per_batch',
        defaultValue: '50',
        sectionIds: [restaurant.id],
      });
    expect(gas.status).toBe(201);
    expect(gas.body.data.sections).toEqual([{ id: restaurant.id, name: 'Restaurant' }]);
  });

  it('kitchens belong to an active branch', async () => {
    const branch = await db().branch.findUniqueOrThrow({ where: { code: 'MAIN' } });
    const res = await api()
      .post(`${M}/kitchens`)
      .set(bearer(admin))
      .send({ code: 'k2', name: 'Bakery kitchen', branchId: branch.id });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: 'K2', branch: { name: 'Main branch' } });
  });
});

describe('settings (FR-SET-11)', () => {
  it('returns defaults and saves changes with an audit entry', async () => {
    const get = await api().get('/api/v1/settings').set(bearer(admin));
    expect(get.body.data.values).toMatchObject({
      'company.name': 'Just Baked',
      'session.idleMinutes': 30,
      'company.logo': null,
    });
    expect(get.body.data.fixed.dateFormat).toBe('DD/MM/YYYY');

    const res = await api()
      .patch('/api/v1/settings')
      .set(bearer(admin))
      .send({ 'session.idleMinutes': 45, 'oil.defaultSplitMethod': 'staff_estimate' });
    expect(res.status).toBe(200);
    expect(res.body.data.values['session.idleMinutes']).toBe(45);
    const audit = await db().auditLog.findFirstOrThrow({ where: { entity: 'settings' } });
    expect(audit.newValue).toEqual({
      'session.idleMinutes': 45,
      'oil.defaultSplitMethod': 'staff_estimate',
    });
  });

  it('validates values and logos', async () => {
    const bad = await api()
      .patch('/api/v1/settings')
      .set(bearer(admin))
      .send({ 'session.idleMinutes': 1, 'company.logo': 'http://x' });
    expect(bad.status).toBe(400);
    const logo = `data:image/png;base64,${Buffer.from('fake').toString('base64')}`;
    const good = await api()
      .patch('/api/v1/settings')
      .set(bearer(admin))
      .send({ 'company.logo': logo });
    expect(good.body.data.values['company.logo']).toBe(logo);
    const audit = await db().auditLog.findFirstOrThrow({ where: { entity: 'settings' } });
    expect(audit.newValue).toEqual({ 'company.logo': '[image]' });
  });

  it('every signed-in user can read the branding', async () => {
    await createUser('cook', SYSTEM_ROLES.kitchenStaff);
    const cook = (await loginAs('cook')).token;
    const res = await api().get('/api/v1/settings/branding').set(bearer(cook));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ companyName: 'Just Baked', logo: null });
  });
});
