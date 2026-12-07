import { ExternalLink, FileText, Image, Paperclip, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { PurchaseDto } from '@jb/contracts';
import { Button, formatDate } from '@jb/ui';
import { errorMessage } from '@/lib/apiError';
import { openFile } from '@/lib/download';
import { ATTACHMENT_ACCEPT, attachmentProblem, formatBytes, readAsBase64 } from '@/lib/files';
import { useRemoveAttachmentMutation, useSaveAttachmentMutation } from '@/services/purchasesApi';

/**
 * FR-PUR-01: the purchase's optional attachment (supplier invoice or receipt). Anyone who can see
 * the purchase opens it; it can be changed only while the purchase can be edited (BR-13).
 */
export const PurchaseAttachmentCard = ({
  purchase: p,
  canChange,
}: {
  purchase: PurchaseDto;
  canChange: boolean;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [save, saveState] = useSaveAttachmentMutation();
  const [remove, removeState] = useRemoveAttachmentMutation();
  const [opening, setOpening] = useState(false);
  const a = p.attachment;

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const problem = attachmentProblem(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    try {
      await save({
        id: p.id,
        body: { fileName: file.name, content: await readAsBase64(file) },
      }).unwrap();
      toast.success('Attachment saved');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const open = async () => {
    setOpening(true);
    try {
      await openFile(`/purchases/${p.id}/attachment`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setOpening(false);
    }
  };

  const drop = async () => {
    if (!a || !window.confirm(`Remove ${a.fileName} from ${p.number}?`)) return;
    try {
      await remove(p.id).unwrap();
      toast.success('Attachment removed');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const Icon = a?.mimeType === 'application/pdf' ? FileText : Image;

  return (
    <section className="rounded-sm border border-line-soft bg-surface p-5 text-sm shadow-card">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-fg">
        <Paperclip className="h-4 w-4" /> Attachment
      </h2>
      <input
        ref={input}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        className="hidden"
        aria-label="Attachment file"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {a ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Icon className="h-8 w-8 shrink-0 text-fg-subtle" />
            <div className="min-w-0">
              <p className="font-semibold break-all text-fg">{a.fileName}</p>
              <p className="text-xs text-fg-muted">
                {formatBytes(a.size)} · added by {a.uploadedBy.name} on {formatDate(a.uploadedAt)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<ExternalLink className="h-4 w-4" />}
              loading={opening}
              onClick={() => void open()}
            >
              Open
            </Button>
            {canChange && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Upload className="h-4 w-4" />}
                  loading={saveState.isLoading}
                  onClick={() => input.current?.click()}
                >
                  Replace
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 className="h-4 w-4" />}
                  loading={removeState.isLoading}
                  onClick={() => void drop()}
                >
                  Remove
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-fg-subtle">
            No attachment.
            {canChange &&
              ' Attach the supplier’s invoice or receipt: PDF, JPEG or PNG, up to 5 MB.'}
          </p>
          {canChange && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Upload className="h-4 w-4" />}
              loading={saveState.isLoading}
              onClick={() => input.current?.click()}
            >
              Attach file
            </Button>
          )}
        </div>
      )}
    </section>
  );
};
