import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { inputClass } from '../lib/inputClass';
import { Field } from './Field';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  ({ label, error, hint, id, required, className, ...rest }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    return (
      <Field label={label} htmlFor={inputId} error={error} hint={hint} required={required}>
        <input
          ref={ref}
          id={inputId}
          aria-invalid={!!error}
          className={[inputClass(!!error), className].filter(Boolean).join(' ')}
          {...rest}
        />
      </Field>
    );
  },
);
TextField.displayName = 'TextField';
