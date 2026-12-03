import { Router } from 'express';
import { reportQuerySchema, type ReportResultDto } from '@jb/contracts';
import { toPdf, toXlsx } from '@jb/reports';
import { ok, parse } from '../../lib/http';
import { db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import { authorize, kitchenScopedQuery } from '../../middlewares/authorize';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { dashboard } from './dashboard.service';
import { canSeeCategory, REPORTS } from './reports.catalog';

/** FR-RPT-01..08: reports, filtered by date, branch, kitchen and section, exported to Excel or PDF. */
export const reportsRouter = Router();

const dmy = (iso: string) => iso.split('-').reverse().join('/');

/** The report, if this user may open it (SRS 4.12 per-report limits; AT-12 kitchen staff denied). */
const reportFor = (key: string, auth: AuthContext) => {
  const def = REPORTS.find((r) => r.key === key);
  if (!def) throw AppError.notFound('Report');
  if (!canSeeCategory(auth, def.category))
    throw AppError.forbidden('You do not have access to this report');
  return def;
};

const describe = (def: (typeof REPORTS)[number]) => ({
  key: def.key,
  title: def.title,
  description: def.description,
  category: def.category,
  dateless: def.dateless,
  grouped: def.grouped,
});

/** Runs a report and labels the filters used, for the screen and the file header. */
const run = async (key: string, query: unknown, auth: AuthContext): Promise<ReportResultDto> => {
  const def = reportFor(key, auth);
  const q = parse(reportQuerySchema, query);
  const built = await def.build(q, auth);
  const [branch, kitchen, section] = await Promise.all([
    q.branchId ? db().branch.findUnique({ where: { id: q.branchId } }) : null,
    q.kitchenId ? db().kitchen.findUnique({ where: { id: q.kitchenId } }) : null,
    q.sectionId ? db().section.findUnique({ where: { id: q.sectionId } }) : null,
  ]);
  const filters = [
    def.dateless
      ? { label: 'As of', value: 'now' }
      : { label: 'Dates', value: q.from === q.to ? dmy(q.to) : `${dmy(q.from)} – ${dmy(q.to)}` },
    ...(branch ? [{ label: 'Branch', value: branch.name }] : []),
    ...(kitchen ? [{ label: 'Kitchen', value: kitchen.name }] : []),
    ...(section ? [{ label: 'Section', value: section.name }] : []),
    ...(def.grouped ? [{ label: 'Grouped by', value: q.groupBy ?? 'item' }] : []),
  ];
  return {
    definition: describe(def),
    filters,
    columns: built.columns,
    rows: built.rows,
    totals: built.totals ?? null,
  };
};

reportsRouter.get('/', authorize('reports', 'view'), (req, res) => {
  ok(res, REPORTS.filter((r) => canSeeCategory(req.auth!, r.category)).map(describe));
});

/** FR-DSH-01..04: the Admin dashboard. */
reportsRouter.get('/dashboard', authorize('dashboard', 'view'), async (req, res) => {
  ok(res, await dashboard(kitchenScopedQuery(req) as never, req.auth!));
});

reportsRouter.get('/:key', authorize('reports', 'view'), async (req, res) => {
  ok(res, await run(String(req.params.key), kitchenScopedQuery(req), req.auth!));
});

/** FR-RPT-08 / SRS 8.4: Excel or A4 PDF with company name, logo, title, filters, print date and pages. */
reportsRouter.get('/:key/export', authorize('reports', 'export'), async (req, res) => {
  const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
  const r = await run(String(req.params.key), kitchenScopedQuery(req), req.auth!);
  const table = {
    title: r.definition.title,
    companyName: String(await getSetting('company.name')),
    logo: (await getSetting('company.logo')) as string | null,
    filters: r.filters,
    printedAt: new Date(),
    columns: r.columns,
    rows: r.rows,
    totals: r.totals ?? undefined,
  };
  const file = format === 'pdf' ? await toPdf(table) : await toXlsx(table);
  const name = `${r.definition.key}-${String(req.query.from ?? '')}-${String(req.query.to ?? '')}.${format}`;
  res
    .type(
      format === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    .attachment(name)
    .send(file);
});
