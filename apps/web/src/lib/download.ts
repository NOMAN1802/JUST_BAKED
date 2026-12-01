import { setSession } from '@/features/auth/authSlice';
import { refreshSession } from '@/services/session';
import { store } from '@/app/store';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

/** Downloads a file from the API with the user's token (refreshing it once if it expired). */
export const downloadFile = async (path: string, filename: string): Promise<void> => {
  const get = () =>
    fetch(`${BASE}${path}`, {
      credentials: 'include',
      headers: { authorization: `Bearer ${store.getState().auth.accessToken ?? ''}` },
    });

  let res = await get();
  if (res.status === 401) {
    const refreshed = await refreshSession();
    if (refreshed.ok) {
      store.dispatch(setSession(refreshed.data));
      res = await get();
    }
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? 'Download failed');
  }

  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

/** Byte-order mark so Excel opens the CSV as UTF-8. */
const BOM = String.fromCharCode(0xfeff);

/** Saves rows as a CSV file (used for import error reports). */
export const downloadCsv = (filename: string, rows: (string | number)[][]) => {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(','))
    .join('\r\n');
  const url = URL.createObjectURL(new Blob([`${BOM}${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};
