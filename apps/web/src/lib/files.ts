import { PURCHASE_ATTACHMENT_MAX_BYTES, PURCHASE_ATTACHMENT_TYPES } from '@jb/contracts';

/** A chosen file's content as base64 (without the data-URL prefix), as the API expects files. */
export const readAsBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error('Could not read the file'));
    r.readAsDataURL(file);
  });

/** "245 KB", "1.2 MB". */
export const formatBytes = (n: number) =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / (1024 * 1024)).toFixed(1)} MB`;

/** FR-PUR-01: what the file picker offers for a purchase attachment. */
export const ATTACHMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,' + PURCHASE_ATTACHMENT_TYPES.join(',');

/** A quick check before uploading; the API checks the file's content again. */
export const attachmentProblem = (file: File): string | null => {
  if (file.size === 0) return 'The file is empty';
  if (file.size > PURCHASE_ATTACHMENT_MAX_BYTES) return 'The file is larger than 3 MB';
  if (file.type && !(PURCHASE_ATTACHMENT_TYPES as readonly string[]).includes(file.type))
    return 'Attach a PDF, JPEG or PNG file';
  return null;
};
