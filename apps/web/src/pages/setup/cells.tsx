/** A small label shown next to a name, only when `on`. */
export const Tag = ({ on, label }: { on: boolean; label: string }) =>
  on ? (
    <span className="rounded bg-brand-light px-1.5 py-0.5 text-[11px] font-semibold text-brand-dark">
      {label}
    </span>
  ) : null;
