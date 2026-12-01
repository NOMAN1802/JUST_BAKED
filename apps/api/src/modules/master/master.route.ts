import express, { Router, type RequestHandler } from 'express';
import { masterListQuerySchema, type ImportResult } from '@jb/contracts';
import { ZodError } from 'zod';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, pageMeta, parse } from '../../lib/http';
import { db } from '../../lib/prisma';
import { authorize } from '../../middlewares/authorize';
import { AppError } from '../../utils/AppError';
import { buildWorkbook, loadLookups, readSheet, rowToInput, XLSX_MIME } from './excel';
import { createRecord, deleteRecord, findOne, updateRecord } from './master.service';
import type { Input, LookupKey, ResourceDef, Row } from './resource';
import { RESOURCES } from './resources';

const sendXlsx = (res: express.Response, filename: string, buffer: Buffer) => {
  res.setHeader('Content-Type', XLSX_MIME);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
};

const listWhere = (def: ResourceDef, q: ReturnType<typeof masterListQuerySchema.parse>) => {
  const active = q.active ? q.active === 'true' : undefined;
  return {
    ...(active === undefined ? {} : { active }),
    ...(q.search
      ? { OR: def.searchFields.map((f) => ({ [f]: { contains: q.search, mode: 'insensitive' } })) }
      : {}),
  };
};

const resourceRouter = (def: ResourceDef) => {
  const r = Router();
  const can = (action: Parameters<typeof authorize>[1]) => authorize(def.module, action);
  const include = def.include ? { include: def.include } : {};

  r.get('/', can('view'), async (req, res) => {
    const q = parse(masterListQuerySchema, req.query);
    const where = listWhere(def, q);
    const all = q.all === 'true';
    const [rows, total] = await Promise.all([
      def.delegate(db()).findMany({
        where,
        ...include,
        orderBy: def.orderBy,
        ...(all ? { take: 2000 } : { skip: (q.page - 1) * q.limit, take: q.limit }),
      }),
      def.delegate(db()).count({ where }),
    ]);
    ok(res, rows.map(def.toDto), {
      meta: pageMeta(all ? 1 : q.page, all ? Math.max(total, 1) : q.limit, total),
    });
  });

  // FR-SET-12: Excel export, template and import.
  r.get('/export', can('view'), can('export'), async (_req, res) => {
    const rows = await def.delegate(db()).findMany({ ...include, orderBy: def.orderBy });
    sendXlsx(res, `${def.key}.xlsx`, await buildWorkbook(def, rows.map(def.toDto)));
  });

  r.get('/template', can('create'), async (_req, res) => {
    sendXlsx(res, `${def.key}-template.xlsx`, await buildWorkbook(def));
  });

  const rawXlsx: RequestHandler = express.raw({ type: () => true, limit: '5mb' });

  r.post('/import', can('create'), can('edit'), rawXlsx, async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw AppError.badRequest('Upload an .xlsx file', 'BAD_FILE');
    }
    const dryRun = req.query.dryRun !== 'false';
    const sheetRows = await readSheet(req.body, def);
    const needed = new Set(def.excel.map((c) => c.lookup).filter(Boolean) as LookupKey[]);
    const lookups = await loadLookups(db(), needed);
    const headerOf = new Map(def.excel.map((c) => [c.field, c.header]));
    const keyField = def.unique[0]!.field;

    const result: ImportResult = {
      dryRun,
      rows: sheetRows.length,
      created: 0,
      updated: 0,
      errors: [],
    };
    const plan: { existing: Row | null; input: Input }[] = [];
    const seenKeys = new Map<string, number>();

    for (const row of sheetRows) {
      const { input: raw, problems } = rowToInput(def, row, lookups);
      const messages = [...problems];
      try {
        const key =
          typeof raw[keyField] === 'string' ? (raw[keyField] as string).toLowerCase() : undefined;
        if (key && seenKeys.has(key)) {
          messages.push(`${headerOf.get(keyField)}: also used on row ${seenKeys.get(key)}`);
        } else if (key) {
          seenKeys.set(key, row.rowNumber);
        }
        const existing = key
          ? await def.delegate(db()).findFirst({
              where: { [keyField]: { equals: raw[keyField], mode: 'insensitive' } },
              ...include,
            })
          : null;
        const input = (existing ? def.updateSchema : def.createSchema).parse(raw);
        if (messages.length === 0) {
          // Run the same checks as the API without writing.
          const merged = existing ? { ...def.toInput?.(existing), ...input } : input;
          await def.validate?.(db(), merged, existing);
          plan.push({ existing, input });
        }
      } catch (e) {
        if (e instanceof ZodError) {
          messages.push(
            ...e.issues.map(
              (i) => `${headerOf.get(String(i.path[0])) ?? i.path.join('.')}: ${i.message}`,
            ),
          );
        } else if (e instanceof AppError) {
          messages.push(e.message);
        } else throw e;
      }
      if (messages.length) result.errors.push({ row: row.rowNumber, messages });
    }

    result.created = plan.filter((p) => !p.existing).length;
    result.updated = plan.length - result.created;

    if (!dryRun && plan.length) {
      const meta = auditMeta(req);
      await db().$transaction(
        async (tx) => {
          for (const p of plan) {
            if (p.existing) await updateRecord(tx, def, p.existing, p.input, meta);
            else await createRecord(tx, def, p.input, meta);
          }
        },
        { timeout: 120_000 },
      );
    }
    ok(res, result);
  });

  r.get('/:id', can('view'), async (req, res) => {
    ok(res, def.toDto(await findOne(db(), def, idParam(req))));
  });

  r.post('/', can('create'), async (req, res) => {
    const input = parse(def.createSchema, req.body);
    const dto = await db().$transaction((tx) => createRecord(tx, def, input, auditMeta(req)));
    ok(res, dto, { status: 201, message: `${def.label} created` });
  });

  r.patch('/:id', can('edit'), async (req, res) => {
    const id = idParam(req);
    const input = parse(def.updateSchema, req.body);
    const dto = await db().$transaction(async (tx) =>
      updateRecord(tx, def, await findOne(tx, def, id), input, auditMeta(req)),
    );
    ok(res, dto, { message: `${def.label} updated` });
  });

  r.delete('/:id', can('delete'), async (req, res) => {
    const id = idParam(req);
    await db().$transaction(async (tx) =>
      deleteRecord(tx, def, await findOne(tx, def, id), auditMeta(req)),
    );
    ok(res, null, { message: `${def.label} deleted` });
  });

  return r;
};

/** /api/v1/master/<resource> for every master list (FR-SET-01..13). */
export const masterRouter = Router();
for (const def of RESOURCES) masterRouter.use(`/${def.key}`, resourceRouter(def));
