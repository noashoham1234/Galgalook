import { PHYSIO_REQUEST_STATUS_LABELS, type PhysioRequestStatus } from '@galgalook/shared';
import { CheckCircle2, Hand, Inbox } from 'lucide-react';

// Its own small file: the bell (on every screen) shows it without loading the requests screen.
const STATUS_LOOK: Record<PhysioRequestStatus, { icon: typeof Inbox; className: string }> = {
  requested: { icon: Inbox, className: 'bg-amber-100 text-amber-900 ring-amber-300' },
  in_progress: { icon: Hand, className: 'bg-sky-100 text-sky-900 ring-sky-300' },
  done: { icon: CheckCircle2, className: 'bg-emerald-100 text-emerald-900 ring-emerald-300' },
};

/** The step in words + icon + color – the same tag in the list, the request window and the bell. */
export function PhysioStatusTag({ status, small = false }: { status: PhysioRequestStatus; small?: boolean }) {
  const look = STATUS_LOOK[status];
  const Icon = look.icon;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full font-semibold ring-1 ${small ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'} ${look.className}`}
      data-physio-status={status}
    >
      <Icon aria-hidden="true" className={small ? 'size-3.5' : 'size-4'} />
      {PHYSIO_REQUEST_STATUS_LABELS[status]}
    </span>
  );
}
