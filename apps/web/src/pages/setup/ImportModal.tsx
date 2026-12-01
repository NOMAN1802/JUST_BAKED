import { CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ImportResult } from '@jb/contracts';
import { Button, Modal } from '@jb/ui';
import { errorMessage } from '@/lib/apiError';
import { downloadCsv, downloadFile } from '@/lib/download';
import { useImportMasterMutation } from '@/services/masterApi';
import type { MasterConfig } from './types';

/** FR-SET-12: download a template, check a file (dry run), then import the valid rows. */
export const ImportModal = ({
  config,
  open,
  onClose,
}: {
  config: MasterConfig;
  open: boolean;
  onClose: () => void;
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [runImport, { isLoading }] = useImportMasterMutation();

  const close = () => {
    setFile(null);
    setPreview(null);
    onClose();
  };

  const check = async (f: File) => {
    setFile(f);
    setPreview(null);
    try {
      setPreview(await runImport({ resource: config.resource, file: f, dryRun: true }).unwrap());
    } catch (e) {
      toast.error(errorMessage(e, 'Could not read the file'));
      setFile(null);
    }
  };

  const commit = async () => {
    if (!file) return;
    try {
      const r = await runImport({ resource: config.resource, file, dryRun: false }).unwrap();
      toast.success(
        `Imported: ${r.created} new, ${r.updated} updated${r.errors.length ? `, ${r.errors.length} rows skipped` : ''}`,
      );
      close();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const valid = preview ? preview.created + preview.updated : 0;

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title={`Import ${config.title.toLowerCase()} from Excel`}
      description="Rows that match an existing code or name are updated; others are added. Nothing is deleted."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => void commit()}
            disabled={!preview || valid === 0}
            loading={isLoading && !!preview}
          >
            Import {valid > 0 ? `${valid} row${valid === 1 ? '' : 's'}` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
          <div className="text-sm text-slate-600">
            <p className="font-semibold text-slate-800">1. Start from the template</p>
            <p>It has the right columns and a “How to fill” sheet.</p>
          </div>
          <Button
            variant="secondary"
            icon={<Download className="h-4 w-4" />}
            onClick={() =>
              downloadFile(
                `/master/${config.resource}/template`,
                `${config.resource}-template.xlsx`,
              ).catch((e: Error) => toast.error(e.message))
            }
          >
            Template
          </Button>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-6 text-center hover:border-brand hover:bg-brand-light/20">
          <FileSpreadsheet className="h-8 w-8 text-brand" />
          <span className="text-sm font-semibold text-slate-700">
            {file ? file.name : '2. Choose the filled-in .xlsx file'}
          </span>
          <span className="text-xs text-slate-400">
            We check every row before anything is saved
          </span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void check(f);
              e.target.value = '';
            }}
          />
        </label>

        {isLoading && !preview && <p className="text-sm text-slate-500">Checking the file…</p>}

        {preview && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="text-2xl font-bold text-emerald-700">{preview.created}</p>
                <p className="text-xs text-emerald-700">new</p>
              </div>
              <div className="rounded-xl bg-sky-50 p-3">
                <p className="text-2xl font-bold text-sky-700">{preview.updated}</p>
                <p className="text-xs text-sky-700">updates</p>
              </div>
              <div
                className={`rounded-xl p-3 ${preview.errors.length ? 'bg-rose-50' : 'bg-slate-50'}`}
              >
                <p
                  className={`text-2xl font-bold ${preview.errors.length ? 'text-rose-700' : 'text-slate-400'}`}
                >
                  {preview.errors.length}
                </p>
                <p
                  className={`text-xs ${preview.errors.length ? 'text-rose-700' : 'text-slate-400'}`}
                >
                  with errors
                </p>
              </div>
            </div>

            {preview.errors.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />{' '}
                {preview.rows === 1 ? 'The row is' : `All ${preview.rows} rows are`} ready to
                import.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-600">
                    These rows will be skipped. Fix them and import again.
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Upload className="h-4 w-4 rotate-180" />}
                    onClick={() =>
                      downloadCsv(`${config.resource}-import-errors.csv`, [
                        ['Row', 'Problems'],
                        ...preview.errors.map((e) => [e.row, e.messages.join('; ')]),
                      ])
                    }
                  >
                    Download errors
                  </Button>
                </div>
                <div className="max-h-56 overflow-y-auto rounded-xl border border-rose-100">
                  <table className="min-w-full text-sm">
                    <tbody className="divide-y divide-rose-50">
                      {preview.errors.map((e) => (
                        <tr key={e.row}>
                          <td className="w-16 px-3 py-2 align-top font-mono text-xs text-slate-500">
                            Row {e.row}
                          </td>
                          <td className="px-3 py-2 text-rose-700">
                            {e.messages.map((m) => (
                              <p key={m}>{m}</p>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
