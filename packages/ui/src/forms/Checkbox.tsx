import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  description?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, id, className, ...rest }, ref) => {
    const autoId = useId();
    const boxId = id ?? autoId;
    return (
      <label htmlFor={boxId} className="flex cursor-pointer items-start gap-3">
        <input
          ref={ref}
          id={boxId}
          type="checkbox"
          className={['mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand', className]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        />
        {(label || description) && (
          <span className="text-sm">
            {label && <span className="font-medium text-slate-700">{label}</span>}
            {description && <span className="block text-xs text-slate-500">{description}</span>}
          </span>
        )}
      </label>
    );
  },
);
Checkbox.displayName = 'Checkbox';
