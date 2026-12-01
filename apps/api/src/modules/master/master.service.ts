import { Prisma } from '@jb/db';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import type { Db } from '../../lib/prisma';
import { AppError } from '../../utils/AppError';
import type { Input, ResourceDef, Row } from './resource';

/** Case-insensitive uniqueness, with a friendly message (e.g. "A material with this code already exists"). */
export const assertUnique = async (c: Db, def: ResourceDef, input: Input, exceptId?: string) => {
  for (const u of def.unique) {
    const value = input[u.field];
    if (typeof value !== 'string') continue;
    const hit = await def.delegate(c).findFirst({
      where: {
        [u.field]: { equals: value, mode: 'insensitive' },
        ...(exceptId ? { NOT: { id: exceptId } } : {}),
      },
    });
    if (hit) {
      throw AppError.conflict(
        `A ${def.label.toLowerCase()} with this ${u.label} already exists`,
        'DUPLICATE',
      );
    }
  }
};

export const findOne = async (c: Db, def: ResourceDef, id: string) => {
  const row = await def
    .delegate(c)
    .findUnique({ where: { id }, ...(def.include ? { include: def.include } : {}) });
  if (!row) throw AppError.notFound(def.label);
  return row;
};

export const createRecord = async (c: Db, def: ResourceDef, input: Input, meta: AuditMeta) => {
  await assertUnique(c, def, input);
  await def.validate?.(c, input, null);
  const row = await def.delegate(c).create({
    data: def.toData(input, 'create'),
    ...(def.include ? { include: def.include } : {}),
  });
  const dto = def.toDto(row);
  await writeAudit(c, meta, {
    action: 'create',
    entity: def.entity,
    entityId: row.id,
    newValue: dto,
  });
  return dto;
};

export const updateRecord = async (
  c: Db,
  def: ResourceDef,
  existing: Row,
  input: Input,
  meta: AuditMeta,
) => {
  await assertUnique(c, def, input, existing.id);
  const merged = { ...def.toInput?.(existing), ...input };
  await def.validate?.(c, merged, existing);
  const row = await def.delegate(c).update({
    where: { id: existing.id },
    data: def.toData(input, 'update'),
    ...(def.include ? { include: def.include } : {}),
  });
  const dto = def.toDto(row);
  await writeAudit(c, meta, {
    action: input.active === false && existing.active ? 'deactivate' : 'update',
    entity: def.entity,
    entityId: existing.id,
    oldValue: def.toDto(existing),
    newValue: dto,
  });
  return dto;
};

/** FR-SET-13: delete only rows nothing refers to; otherwise ask to switch the row off. */
export const deleteRecord = async (c: Db, def: ResourceDef, existing: Row, meta: AuditMeta) => {
  try {
    await def.delegate(c).delete({ where: { id: existing.id } });
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      (e.code === 'P2003' || e.code === 'P2014')
    ) {
      throw AppError.conflict(
        `This ${def.label.toLowerCase()} is used by other records. Switch it off instead.`,
        'IN_USE',
      );
    }
    throw e;
  }
  await writeAudit(c, meta, {
    action: 'delete',
    entity: def.entity,
    entityId: existing.id,
    oldValue: def.toDto(existing),
  });
};
