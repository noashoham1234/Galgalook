import { transferText } from '@galgalook/shared';
import type { WheelchairDetail } from '@galgalook/shared';
import { Link } from 'react-router';
import { formatDateTime } from '../../lib/format.ts';
import { AssignmentNotes } from '../assignments/history.tsx';

interface Entry {
  key: string;
  at: string;
  body: React.ReactNode;
}

/**
 * The chair's whole history in ONE list, newest first (4R-f, 2026-12-02): movements,
 * assignments (with their notes) and "שליחה לתיקון" / "חזר מתיקון". Shown inside a section
 * that opens on click.
 */
export function ChairHistory({ detail }: { detail: WheelchairDetail }) {
  const entries: Entry[] = [
    ...detail.locationHistory.map((e) => ({
      key: `move-${e.id}`,
      at: e.at,
      body: (
        <>
          <p className="font-medium text-navy-900" data-history-move>
            {e.toPatientName || e.fromPatientName
              ? transferText(e, e.fromPatientName, e.toPatientName ?? e.toLocationName)
              : `${e.fromLocationName ? `${e.fromLocationName} ← ` : ''}${e.toLocationName}`}
          </p>
          <p className="text-sm text-navy-600">
            {e.reason ? <>{e.reason} · </> : null}
            {e.actor}
          </p>
        </>
      ),
    })),
    ...detail.assignmentHistory.map((a) => ({
      key: `assign-${a.id}`,
      at: a.startedAt,
      body: (
        <>
          <p className="font-medium text-navy-900">
            שיוך ל
            <Link to={`/patients/${a.patientId}`} className="underline underline-offset-2 hover:text-teal-700">
              {a.patientDisplayName}
            </Link>{' '}
            · מחלקת {a.patientDepartmentName}
            {a.endedAt ? null : <strong> · עכשיו</strong>}
          </p>
          <AssignmentNotes item={a} />
        </>
      ),
    })),
    ...detail.repairs.flatMap((r) => [
      {
        key: `repair-open-${r.id}`,
        at: r.openedAt,
        body: (
          <p className="text-navy-900">
            <span className="font-medium">נשלח לתיקון</span> · {r.openedBy}
            {r.faultNote ? <> · {r.faultNote}</> : null}
          </p>
        ),
      },
      ...(r.closedAt
        ? [
            {
              key: `repair-close-${r.id}`,
              at: r.closedAt,
              body: (
                <p className="text-navy-900">
                  <span className="font-medium">חזר מתיקון</span>
                  {r.closedBy ? <> · {r.closedBy}</> : null}
                </p>
              ),
            },
          ]
        : []),
    ]),
  ].sort((x, y) => y.at.localeCompare(x.at));

  if (entries.length === 0) return <p className="text-navy-600">אין עדיין היסטוריה לכיסא הזה.</p>;
  return (
    <ol className="space-y-4 border-s-2 border-navy-100 ps-4" data-chair-history>
      {entries.map((e) => (
        <li key={e.key} className="relative">
          <span aria-hidden="true" className="absolute -start-[1.4rem] top-1.5 size-3 rounded-full bg-teal-600 ring-4 ring-white" />
          <p className="text-sm text-navy-600">
            <span className="ltr-nums">{formatDateTime(e.at)}</span>
          </p>
          {e.body}
        </li>
      ))}
    </ol>
  );
}
