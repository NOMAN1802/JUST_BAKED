import type { PersonRef } from '@jb/contracts';
import type { Db } from './prisma';

/** Loads names for user ids (audit-style columns have no foreign key). */
export const peopleById = async (
  c: Db,
  ids: (string | null | undefined)[],
): Promise<Map<string, PersonRef>> => {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unique.length) return new Map();
  const users = await c.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(users.map((u) => [u.id, u]));
};

export const personOf = (
  map: Map<string, PersonRef>,
  id: string | null | undefined,
): PersonRef | null => (id ? (map.get(id) ?? { id, name: 'Unknown user' }) : null);
