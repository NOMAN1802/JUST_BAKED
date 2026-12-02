import { Minus, Plus } from 'lucide-react';
import { cn } from '@jb/ui';
import { D } from '@/lib/num';

export interface NumberStepperProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  step?: string;
  min?: string;
  unit?: string;
  hint?: string;
  error?: string;
  decimals?: number;
}

/**
 * Kitchen-screen quantity input (SRS 8.3, NFR-08): 48 px − / + buttons around a large decimal
 * field, with the unit next to it. Steps use exact decimals.
 */
export const NumberStepper = ({
  label,
  value,
  onChange,
  step = '1',
  min = '0',
  unit,
  hint,
  error,
  decimals = 3,
}: NumberStepperProps) => {
  const bump = (dir: 1 | -1) => {
    const next = D(value).plus(D(step).times(dir));
    onChange((next.lt(min) ? D(min) : next).toDecimalPlaces(decimals).toFixed());
  };
  const id = `stepper-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-700">
        {label}
      </label>
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => bump(-1)}
          disabled={D(value).lte(min)}
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          aria-label={`Less ${label.toLowerCase()}`}
        >
          <Minus className="h-5 w-5" />
        </button>
        <div
          className={cn(
            'flex h-12 min-w-0 flex-1 items-center rounded-xl border bg-white px-3 focus-within:ring-2 focus-within:ring-brand/30',
            error ? 'border-danger' : 'border-slate-300',
          )}
        >
          <input
            id={id}
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value.replace(',', '.'))}
            className="w-full min-w-0 bg-transparent text-center text-xl font-bold text-slate-900 outline-none"
          />
          {unit && <span className="shrink-0 text-sm font-semibold text-slate-400">{unit}</span>}
        </div>
        <button
          type="button"
          onClick={() => bump(1)}
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          aria-label={`More ${label.toLowerCase()}`}
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>
      {error ? (
        <p className="mt-1 text-xs text-danger">{error}</p>
      ) : (
        hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
};
