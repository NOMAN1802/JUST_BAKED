import type { UnitDto } from '@jb/contracts';
import { D } from '@/lib/num';

/**
 * Units an ingredient can be measured in: its own dimension, plus pieces ↔ weight when the
 * ingredient has a weight per piece (BR-02). Returns how many base units one of each holds, for the
 * "= 0.25 kg" preview (the API does the real conversion).
 */
export const unitChoices = (
  units: UnitDto[],
  baseUnitId: string | undefined,
  kgPerPiece: string | null | undefined,
) => {
  const base = units.find((u) => u.id === baseUnitId);
  if (!base) return [];
  const k = kgPerPiece && D(kgPerPiece).gt(0) ? D(kgPerPiece) : null;
  return units
    .filter((u) => u.active || u.id === base.id)
    .flatMap((u) => {
      if (u.dimension === base.dimension)
        return [{ unit: u, perUnit: D(u.factor).dividedBy(base.factor) }];
      if (k && u.dimension === 'count' && base.dimension === 'weight')
        return [{ unit: u, perUnit: D(u.factor).times(k).dividedBy(base.factor) }];
      if (k && u.dimension === 'weight' && base.dimension === 'count')
        return [{ unit: u, perUnit: D(u.factor).dividedBy(k).dividedBy(base.factor) }];
      return [];
    })
    .sort((a, b) => (a.unit.id === base.id ? -1 : b.unit.id === base.id ? 1 : 0));
};
