/* eslint-disable @typescript-eslint/no-explicit-any --
 * The generic master-data layer works over many Prisma models; this file is the one place where
 * their delegates are typed loosely. Each resource definition stays fully typed at its edges. */
import type { MasterResourceKey } from '@jb/contracts';
import type { ZodType } from 'zod';
import type { Db } from '../../lib/prisma';

/** The subset of a Prisma model delegate the generic routes use. */
export interface Delegate {
  findMany(args: any): Promise<any[]>;
  findFirst(args: any): Promise<any | null>;
  findUnique(args: any): Promise<any | null>;
  count(args: any): Promise<number>;
  create(args: any): Promise<any>;
  update(args: any): Promise<any>;
  delete(args: any): Promise<any>;
}

export type Row = Record<string, any>;
export type Input = Record<string, unknown>;

/** Lookups an Excel column can resolve by name/code/symbol (FR-SET-12). */
export type LookupKey =
  'branch' | 'unit' | 'materialCategory' | 'itemCategory' | 'section' | 'material';

export interface ExcelColumn {
  header: string;
  field: string;
  required?: boolean;
  /** Shown in the template's example row. */
  example?: string | number;
  /** Short help shown on the template's "How to fill" sheet. */
  note?: string;
  kind?: 'text' | 'bool' | 'lookup' | 'lookupList';
  lookup?: LookupKey;
  /** The cell value when exporting a row. */
  get: (dto: any) => string | number | boolean | null | undefined;
}

export interface ResourceDef {
  key: MasterResourceKey;
  /** Audit-log entity name. */
  entity: string;
  /** Singular label for messages ("Material"). */
  label: string;
  module: 'masterData' | 'settings';
  delegate: (c: Db) => Delegate;
  include?: Row;
  orderBy: Row | Row[];
  searchFields: string[];
  /** Fields that must be unique (case-insensitive). The first one is the Excel upsert key. */
  unique: { field: string; label: string }[];
  createSchema: ZodType<Input>;
  updateSchema: ZodType<Input>;
  toDto: (row: Row) => unknown;
  /** Validated input → Prisma `data`. Called with only the fields being written. */
  toData: (input: Input, mode: 'create' | 'update') => Row;
  /** Cross-record checks. `merged` = the existing row's fields overlaid with the input. */
  validate?: (c: Db, merged: Input, existing: Row | null) => Promise<void>;
  /** Existing row → the shape of create input, for merging on update. */
  toInput?: (row: Row) => Input;
  excel: ExcelColumn[];
}
