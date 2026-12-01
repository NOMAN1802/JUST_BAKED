import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';
import type { SerializedError } from '@reduxjs/toolkit';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

interface ErrorBody {
  message?: string;
  code?: string;
  errors?: { path: string; message: string }[];
}

const bodyOf = (error: unknown): ErrorBody | undefined => {
  const e = error as FetchBaseQueryError | SerializedError | undefined;
  if (e && 'status' in e && typeof e.data === 'object' && e.data) return e.data as ErrorBody;
  return undefined;
};

/** A readable message for any RTK Query error. */
export const errorMessage = (error: unknown, fallback = 'Something went wrong'): string => {
  const e = error as FetchBaseQueryError | undefined;
  if (e && 'status' in e && e.status === 'FETCH_ERROR')
    return 'Cannot reach the server. Check your connection.';
  return bodyOf(error)?.message ?? fallback;
};

export const errorCode = (error: unknown): string | undefined => bodyOf(error)?.code;

/** Copies server-side field errors onto the form. Returns true if any were applied. */
export const applyFieldErrors = <T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
): boolean => {
  const fields = bodyOf(error)?.errors ?? [];
  fields.forEach((f) => setError(f.path as Path<T>, { message: f.message }));
  return fields.length > 0;
};
