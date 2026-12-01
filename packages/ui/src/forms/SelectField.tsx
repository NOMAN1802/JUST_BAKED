import { forwardRef, useId, type SelectHTMLAttributes } from 'react';
import { inputClass } from '../lib/inputClass';
import { Field } from './Field';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
  options: SelectOption[];
  placeholder?: string;
}

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(
  ({ label, error, hint, id, required, options, placeholder, className, ...rest }, ref) => {
    const autoId = useId();
    const selectId = id ?? autoId;
    return (
      <Field label={label} htmlFor={selectId} error={error} hint={hint} required={required}>
        <select
          ref={ref}
          id={selectId}
          aria-invalid={!!error}
          className={[inputClass(!!error), 'pr-8', className].filter(Boolean).join(' ')}
          {...rest}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
    );
  },
);
SelectField.displayName = 'SelectField';
