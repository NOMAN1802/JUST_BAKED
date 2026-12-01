import type { MasterResourceKey } from '@jb/contracts';
import type { Column, SelectOption } from '@jb/ui';
import type { MasterRow } from '@/services/masterApi';

interface FieldBase {
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  /** Take the full form width. */
  wide?: boolean;
}

export type FieldSpec =
  | (FieldBase & { type: 'text' | 'email' | 'tel'; placeholder?: string })
  | (FieldBase & { type: 'decimal'; placeholder?: string })
  | (FieldBase & {
      type: 'select';
      options?: SelectOption[];
      lookup?: MasterResourceKey;
      lookupLabel?: (row: MasterRow) => string;
    })
  | (FieldBase & {
      type: 'multi';
      lookup: MasterResourceKey;
      lookupLabel?: (row: MasterRow) => string;
    })
  | (FieldBase & { type: 'checkbox'; description?: string });

export interface MasterConfig<T = MasterRow> {
  resource: MasterResourceKey;
  title: string;
  singular: string;
  description: string;
  columns: Column<T>[];
  fields: FieldSpec[];
  /** Form values for a new row (null) or an existing one. */
  toForm: (row: T | null) => Record<string, unknown>;
}

/** Lets each config use its own DTO type while the generic screens see MasterRow. */
export const defineConfig = <T>(c: MasterConfig<T>) => c as unknown as MasterConfig<MasterRow>;
