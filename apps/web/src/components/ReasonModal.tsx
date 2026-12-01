import { useState } from 'react';
import { Button, Modal } from '@jb/ui';

export interface ReasonModalProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

/** Asks for a reason before rejecting, reversing or unlocking (SRS: these always need one). */
export const ReasonModal = (props: ReasonModalProps) =>
  props.open ? <ReasonForm {...props} /> : null;

const ReasonForm = ({
  title,
  description,
  confirmLabel,
  danger,
  loading,
  onConfirm,
  onClose,
}: ReasonModalProps) => {
  const [reason, setReason] = useState('');
  const short = reason.trim().length < 3;
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={short}
            loading={loading}
            onClick={() => onConfirm(reason.trim())}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-700">Reason</span>
        <textarea
          autoFocus
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-brand focus:ring-4 focus:ring-brand/20 focus:outline-none"
          placeholder="This is saved with the record and in the audit log"
        />
      </label>
    </Modal>
  );
};
