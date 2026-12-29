/** A labelled bar for "how far along", in whole per cent. */
export function ProgressBar({ label, percent }: { label: string; percent: number }) {
  return (
    <div className="space-y-1"><div className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums">{percent}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-brand-600" style={{ width: `${percent}%` }} /></div></div>
  );
}
