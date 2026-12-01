import type { AdjustmentType } from '@jb/contracts';

export const ADJUSTMENT_TEXT: Record<
  AdjustmentType,
  { title: string; singular: string; description: string }
> = {
  damage: {
    title: 'Damage',
    singular: 'damage record',
    description:
      'Spoiled or damaged goods. They leave stock (oldest price tag first) once the Manager approves.',
  },
  count: {
    title: 'Stock count',
    singular: 'stock count',
    description:
      'After a physical count, record what is really there. The difference is posted when the Manager approves.',
  },
};
