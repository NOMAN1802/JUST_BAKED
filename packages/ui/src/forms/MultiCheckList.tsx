import { Search } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { inputClass } from '../lib/inputClass';
import { Field } from './Field';
import type { SelectOption } from './SelectField';

export interface MultiCheckListProps {
  label?: string;
  options: SelectOption[];
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
  hint?: string;
  /** Show a filter box when there are more options than this. */
  searchAbove?: number;
  emptyText?: string;
}

/** A scrollable list of checkboxes for picking several items (units, materials, sections). */
export const MultiCheckList = ({
  label,
  options,
  value,
  onChange,
  error,
  hint,
  searchAbove = 8,
  emptyText = 'Nothing to pick yet',
}: MultiCheckListProps) => {
  const id = useId();
  const [filter, setFilter] = useState('');
  const shown = useMemo(
    () => options.filter((o) => o.label.toLowerCase().includes(filter.trim().toLowerCase())),
    [options, filter],
  );
  const selected = new Set(value);
  const toggle = (v: string) =>
    onChange(selected.has(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <Field label={label} htmlFor={id} error={error} hint={hint ?? `${value.length} selected`}>
      <div
        id={id}
        className="rounded-lg border border-line-strong bg-surface"
        role="group"
        aria-label={label}
      >
        {options.length > searchAbove && (
          <div className="relative border-b border-line-soft p-2">
            <Search className="absolute top-4.5 left-4.5 h-4 w-4 text-fg-subtle" />
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter"
              className={`${inputClass()} h-8 pl-8`}
              aria-label={`Filter ${label ?? 'options'}`}
            />
          </div>
        )}
        <div className="max-h-44 space-y-0.5 overflow-y-auto p-2">
          {shown.length === 0 && <p className="px-2 py-1 text-sm text-fg-subtle">{emptyText}</p>}
          {shown.map((o) => (
            <label
              key={o.value}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-surface-2"
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand"
                checked={selected.has(o.value)}
                onChange={() => toggle(o.value)}
              />
              <span className="text-fg-2">{o.label}</span>
            </label>
          ))}
        </div>
      </div>
    </Field>
  );
};
