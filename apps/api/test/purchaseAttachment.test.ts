import { beforeEach, describe, expect, it } from 'vitest';
import { PURCHASE_ATTACHMENT_MAX_BYTES, SYSTEM_ROLES } from '@jb/contracts';
import { todayDhaka } from '../src/lib/dates';
import { db } from '../src/lib/prisma';
import { api, bearer, createUser, loginAs, resetDb } from './helpers';

let store: string;
let store2: string;
let boss: string;
let cook: string;
let ids: { kg: string; flour: string; supplier: string };

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n');
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('IHDR-and-the-rest'),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('JFIF-body')]);
const b64 = (b: Buffer) => b.toString('base64');

const draft = async (token = store) => {
  const res = await api()
    .post('/api/v1/purchases')
    .set(bearer(token))
    .send({
      date: todayDhaka(),
      supplierId: ids.supplier,
      lines: [{ materialId: ids.flour, unitId: ids.kg, qty: '10', unitPrice: '60' }],
    });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
};
const attach = (id: string, fileName: string, content: Buffer | string, token = store) =>
  api()
    .put(`/api/v1/purchases/${id}/attachment`)
    .set(bearer(token))
    .send({ fileName, content: typeof content === 'string' ? content : b64(content) });
const file = (id: string, token = boss) =>
  api()
    .get(`/api/v1/purchases/${id}/attachment`)
    .set(bearer(token))
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });

beforeEach(async () => {
  await resetDb();
  await createUser('admin');
  await createUser('store', SYSTEM_ROLES.storeKeeper);
  await createUser('store2', SYSTEM_ROLES.storeKeeper);
  await createUser('boss', SYSTEM_ROLES.manager);
  await createUser('cook', SYSTEM_ROLES.kitchenStaff);
  store = (await loginAs('store')).token;
  store2 = (await loginAs('store2')).token;
  boss = (await loginAs('boss')).token;
  cook = (await loginAs('cook')).token;
  const kg = (await db().unit.findUniqueOrThrow({ where: { symbol: 'kg' } })).id;
  const cat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Dry goods' } });
  const flour = await db().material.create({
    data: { code: 'FLOUR', name: 'Flour', categoryId: cat.id, baseUnitId: kg },
  });
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });
  ids = { kg, flour: flour.id, supplier: supplier.id };
});

describe('purchase attachment (FR-PUR-01)', () => {
  it('the creator attaches a PDF to a draft; anyone who can view purchases opens it', async () => {
    const id = await draft();
    const res = await attach(id, 'invoice 123.pdf', PDF);
    expect(res.status).toBe(200);
    expect(res.body.data.attachment).toMatchObject({
      fileName: 'invoice 123.pdf',
      mimeType: 'application/pdf',
      size: PDF.length,
      uploadedBy: { name: 'store' },
    });

    const got = await file(id);
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('application/pdf');
    expect(got.headers['content-disposition']).toContain("filename*=UTF-8''invoice%20123.pdf");
    expect(got.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.compare(got.body as Buffer, PDF)).toBe(0);

    // The purchase itself carries only the details, never the file.
    const p = await api().get(`/api/v1/purchases/${id}`).set(bearer(boss));
    expect(p.body.data.attachment.size).toBe(PDF.length);
    expect(p.body.data.attachment.data).toBeUndefined();
  });

  it('takes the type from the content, not the name, and accepts only PDF, JPEG and PNG', async () => {
    const id = await draft();
    const png = await attach(id, 'photo.pdf', PNG);
    expect(png.body.data.attachment.mimeType).toBe('image/png');

    for (const bad of [
      Buffer.from('just text, named like a pdf'),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.from('PK\x03\x04 a zip file'),
    ]) {
      const res = await attach(id, 'invoice.pdf', bad);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('UNSUPPORTED_FILE');
    }
    // The PNG is still the attachment.
    const kept = await db().purchaseAttachment.findUniqueOrThrow({ where: { purchaseId: id } });
    expect(kept.mimeType).toBe('image/png');
  });

  it('refuses a file over 5 MB and an empty one', async () => {
    const id = await draft();
    const big = Buffer.concat([PNG, Buffer.alloc(PURCHASE_ATTACHMENT_MAX_BYTES + 1 - PNG.length)]);
    const tooBig = await attach(id, 'big.png', big);
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.message).toContain('5 MB');

    const atLimit = Buffer.concat([PNG, Buffer.alloc(PURCHASE_ATTACHMENT_MAX_BYTES - PNG.length)]);
    expect((await attach(id, 'ok.png', atLimit)).status).toBe(200);

    expect((await attach(id, 'empty.pdf', '')).status).toBe(400);
    expect((await attach(id, 'not-base64.pdf', '%%%%')).status).toBe(400);
  });

  it('replaces the attachment, keeping one per purchase', async () => {
    const id = await draft();
    await attach(id, 'first.pdf', PDF);
    const res = await attach(id, 'second.jpg', JPEG);
    expect(res.body.data.attachment).toMatchObject({
      fileName: 'second.jpg',
      mimeType: 'image/jpeg',
    });
    expect(await db().purchaseAttachment.count({ where: { purchaseId: id } })).toBe(1);
  });

  it('strips folders and control characters from the file name', async () => {
    const id = await draft();
    const res = await attach(id, 'C:\\Users\\x\\..\\inv\u0007oice.pdf', PDF);
    expect(res.body.data.attachment.fileName).toBe('invoice.pdf');
  });

  it('removes the attachment while the purchase is a draft', async () => {
    const id = await draft();
    await attach(id, 'invoice.pdf', PDF);
    const res = await api().delete(`/api/v1/purchases/${id}/attachment`).set(bearer(store));
    expect(res.status).toBe(200);
    expect(res.body.data.attachment).toBeNull();
    expect((await file(id)).status).toBe(404);
    const again = await api().delete(`/api/v1/purchases/${id}/attachment`).set(bearer(store));
    expect(again.status).toBe(404);
  });

  it('can no longer change once sent or approved (BR-13), but can again after a rejection', async () => {
    const id = await draft();
    await attach(id, 'invoice.pdf', PDF);
    await api().post(`/api/v1/purchases/${id}/submit`).set(bearer(store));

    const sent = await attach(id, 'other.pdf', PDF);
    expect(sent.status).toBe(409);
    expect(sent.body.code).toBe('NOT_EDITABLE');
    const del = await api().delete(`/api/v1/purchases/${id}/attachment`).set(bearer(store));
    expect(del.status).toBe(409);

    await api()
      .post(`/api/v1/purchases/${id}/reject`)
      .set(bearer(boss))
      .send({ reason: 'Wrong invoice attached' });
    expect((await attach(id, 'right.pdf', PDF)).status).toBe(200);

    await api().post(`/api/v1/purchases/${id}/submit`).set(bearer(store));
    await api().post(`/api/v1/purchases/${id}/approve`).set(bearer(boss));
    expect((await attach(id, 'late.pdf', PDF)).status).toBe(409);
    // Still readable after approval.
    expect((await file(id)).status).toBe(200);
  });

  it('only the creator (or the Admin) changes it; kitchen staff cannot open it', async () => {
    const id = await draft();
    expect((await attach(id, 'invoice.pdf', PDF, store2)).status).toBe(403);
    expect((await attach(id, 'invoice.pdf', PDF, boss)).status).toBe(403); // no purchases:edit
    const admin = (await loginAs('admin')).token;
    expect((await attach(id, 'invoice.pdf', PDF, admin)).status).toBe(200);
    expect((await file(id, cook)).status).toBe(403);
    expect((await file(id, store2)).status).toBe(200);
  });

  it('writes the details, not the file, to the audit log', async () => {
    const id = await draft();
    await attach(id, 'invoice.pdf', PDF);
    await api().delete(`/api/v1/purchases/${id}/attachment`).set(bearer(store));
    const rows = await db().auditLog.findMany({
      where: { entity: 'purchase_attachment', entityId: id },
      orderBy: { id: 'asc' },
    });
    expect(rows.map((r) => r.action)).toEqual(['create', 'delete']);
    expect(rows[0]!.newValue).toMatchObject({ fileName: 'invoice.pdf', size: PDF.length });
    expect(rows[1]!.oldValue).toMatchObject({ fileName: 'invoice.pdf' });
    expect(JSON.stringify(rows.map((r) => [r.oldValue, r.newValue]))).not.toContain(b64(PDF));
  });

  it('goes with the draft when the draft is discarded', async () => {
    const id = await draft();
    await attach(id, 'invoice.pdf', PDF);
    await api().delete(`/api/v1/purchases/${id}`).set(bearer(store));
    expect(await db().purchaseAttachment.count()).toBe(0);
  });
});
