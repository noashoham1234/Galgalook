import type { WheelchairStatus } from '@galgalook/shared';
import { statusLabels } from '../i18n/he.ts';

const styles: Record<WheelchairStatus, { pill: string; dot: string }> = {
  available: { pill: 'bg-teal-50 text-teal-800 ring-teal-200', dot: 'bg-teal-600' },
  assigned: { pill: 'bg-navy-50 text-navy-800 ring-navy-200', dot: 'bg-navy-700' },
  in_repair: { pill: 'bg-amber-50 text-amber-900 ring-amber-200', dot: 'bg-amber-500' },
  retired: { pill: 'bg-slate-100 text-slate-700 ring-slate-200', dot: 'bg-slate-500' },
};

/** Status is shown with text + color, never color alone. */
export function StatusBadge({ status }: { status: WheelchairStatus }) {
  const s = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${s.pill}`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${s.dot}`} />
      {statusLabels[status]}
    </span>
  );
}
