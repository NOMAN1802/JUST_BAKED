import { Check, CircleDot, Clock, RotateCcw, Send, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PersonRef } from '@jb/contracts';
import { StatusBadge, formatDateTime } from '@jb/ui';

interface Step {
  icon: ReactNode;
  label: string;
  by?: PersonRef | null;
  at?: string | null;
  note?: string | null;
  tone?: 'ok' | 'bad' | 'wait';
}

export interface WorkflowInfo {
  status: string;
  createdBy: PersonRef;
  createdAt: string;
  submittedAt: string | null;
  approvedBy: PersonRef | null;
  approvedAt: string | null;
  rejectedBy?: PersonRef | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  reversedBy?: PersonRef | null;
  reversedAt?: string | null;
  reversalReason?: string | null;
}

/** SRS 6: where a record is in draft → submitted → approved | rejected → reversed. */
export const WorkflowPanel = ({
  record,
  actions,
}: {
  record: WorkflowInfo;
  actions?: ReactNode;
}) => {
  const steps: Step[] = [
    {
      icon: <CircleDot className="h-4 w-4" />,
      label: 'Created',
      by: record.createdBy,
      at: record.createdAt,
    },
  ];
  if (record.submittedAt)
    steps.push({
      icon: <Send className="h-4 w-4" />,
      label: 'Sent for approval',
      at: record.submittedAt,
    });
  if (record.status === 'submitted')
    steps.push({
      icon: <Clock className="h-4 w-4" />,
      label: 'Waiting for approval',
      tone: 'wait',
    });
  if (record.rejectedAt && (record.status === 'rejected' || record.status === 'draft'))
    steps.push({
      icon: <X className="h-4 w-4" />,
      label: 'Rejected',
      by: record.rejectedBy,
      at: record.rejectedAt,
      note: record.rejectionReason,
      tone: 'bad',
    });
  if (record.approvedAt)
    steps.push({
      icon: <Check className="h-4 w-4" />,
      label: 'Approved',
      by: record.approvedBy,
      at: record.approvedAt,
      tone: 'ok',
    });
  if (record.reversedAt)
    steps.push({
      icon: <RotateCcw className="h-4 w-4" />,
      label: 'Reversed',
      by: record.reversedBy,
      at: record.reversedAt,
      note: record.reversalReason,
      tone: 'bad',
    });

  const tone = {
    ok: 'bg-emerald-100 text-emerald-700',
    bad: 'bg-rose-100 text-rose-700',
    wait: 'bg-amber-100 text-amber-700',
  };
  return (
    <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-wider text-slate-500 uppercase">Status</h2>
        <StatusBadge status={record.status} />
      </div>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span
              className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${s.tone ? tone[s.tone] : 'bg-slate-100 text-slate-500'}`}
            >
              {s.icon}
            </span>
            <div className="text-sm">
              <p className="font-semibold text-slate-800">{s.label}</p>
              {(s.by || s.at) && (
                <p className="text-xs text-slate-500">
                  {s.by?.name}
                  {s.by && s.at ? ' · ' : ''}
                  {s.at ? formatDateTime(s.at) : ''}
                </p>
              )}
              {s.note && (
                <p className="mt-1 rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-700">
                  “{s.note}”
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      {actions && (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-4">{actions}</div>
      )}
    </aside>
  );
};
