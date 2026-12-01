import { ageInYears, formatPlaceWithFloor, formatSeatSize } from '@galgalook/shared';
import { ArrowRight, History, MapPin, Pencil, Printer, QrCode, UserRound, Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useWheelchair } from '../../api/hooks.ts';
import { GuardedLink } from '../../auth/permissions.tsx';
import { useCan } from '../../auth/useCan.ts';
import { NotFoundError } from '../../api/types.ts';
import { ChairTitle } from '../../components/ChairTitle.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { PlaceDot } from '../../components/PlaceColor.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { armrestLabels, common, conditionLabels, footrestLabels } from '../../i18n/he.ts';
import { formatDate, formatDateTime } from '../../lib/format.ts';
import { useIsPhone } from '../../lib/device.ts';
import { ChairAssignmentActions } from '../assignments/ChairAssignmentActions.tsx';
import { AssignmentNotes, LeftTag } from '../assignments/history.tsx';
import { ChairRepairActions, OpenRepairBox, RepairHistory } from '../repairs/RepairParts.tsx';
import { ChairQrSection } from './ChairQrSection.tsx';
import { RetireChairButton, RetiredNotice } from './RetireChair.tsx';

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className={`${cardClass} p-4 sm:p-6`}>
      <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-navy-950">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function Specs({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="border-b border-navy-50 pb-2">
          <dt className="text-sm text-navy-600">{label}</dt>
          <dd className="font-medium text-navy-950">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Optional fields show "לא הוזן" when empty. */
const orNotEntered = (value: ReactNode | null | undefined): ReactNode =>
  value === null || value === undefined || value === '' ? <span className="text-navy-500">{common.notEntered}</span> : value;

export function WheelchairDetailPage() {
  const { id } = useParams();
  const { data, isPending, isError, error, refetch } = useWheelchair(id);
  // Printing is for computers.
  const phone = useIsPhone();
  const canAssign = useCan('assignments.manage');
  const canEditChairs = useCan('chairs.edit');

  const backLink = (
    <Link to="/wheelchairs" className="mb-4 inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700">
      <ArrowRight aria-hidden="true" className="size-5" />
      חזרה לרשימת הכיסאות
    </Link>
  );

  if (isPending) return <>{backLink}<LoadingState label="טוען פרטי כיסא…" /></>;
  if (isError) {
    return (
      <>
        {backLink}
        {error instanceof NotFoundError ? (
          <EmptyState title="הכיסא לא נמצא" description="ייתכן שהקישור שגוי. אפשר לחפש את הכיסא ברשימה." />
        ) : (
          <ErrorState onRetry={() => void refetch()} />
        )}
      </>
    );
  }

  const { wheelchair: w, status, model, seatSize, accessories, location, currentAssignment } = data;
  const titleParts = {
    assetCode: w.assetCode,
    lifecycle: w.lifecycle,
    condition: w.condition,
    patient: currentAssignment
      ? { displayName: currentAssignment.patientDisplayName, departmentName: currentAssignment.patientDepartmentName }
      : null,
    location,
  };

  const locationText = location ? (
    <p className="flex items-center gap-2 text-xl font-bold text-navy-950">
      <PlaceDot color={location.color} className="size-3.5" />
      <span>
        {location.type === 'department' ? 'מחלקת ' : ''}
        {formatPlaceWithFloor(location)}
      </span>
    </p>
  ) : null;

  // Phone (decided 2026-11-29): only what is needed next to the chair – title, model / size
  // (+ accessories), location and the actions. Edit, retire, QR and the histories are on the computer.
  if (phone) {
    return (
      <>
        {backLink}
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              <span>
                <ChairTitle chair={titleParts} />
              </span>
              <StatusBadge status={status} />
            </span>
          }
        />
        <RetiredNotice chair={w} />
        <OpenRepairBox chair={w} repairs={data.repairs} />
        <div className="space-y-4">
          <Section title="מפרט" icon={null}>
            <Specs
              rows={[
                ['דגם', model?.name ?? '—'],
                ['מידה', seatSize ? <span key="size" className="ltr-nums">{formatSeatSize(seatSize)}</span> : '—'],
                ...(accessories.length ? ([['ציוד נלווה', accessories.map((a) => a.name).join(', ')]] as Array<[string, ReactNode]>) : []),
              ]}
            />
          </Section>
          {w.lifecycle === 'retired' ? null : (
            <Section title="מיקום" icon={<MapPin aria-hidden="true" className="size-5 text-teal-700" />}>
              {locationText ?? <p className="font-medium text-navy-800">לא נבחר מחסן לכיסא זה.</p>}
              {currentAssignment ? (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-navy-800">
                  <span>
                    משויך ל
                    <Link to={`/patients/${currentAssignment.patientId}`} className="font-semibold underline underline-offset-2">
                      {currentAssignment.patientDisplayName}
                    </Link>
                  </span>
                  {currentAssignment.patientLeft ? <LeftTag /> : null}
                </p>
              ) : null}
            </Section>
          )}
          {w.lifecycle === 'retired' || (!canAssign && !canEditChairs) ? null : (
            <Section title="פעולות" icon={null}>
              <ChairAssignmentActions detail={data} />
              {w.condition === 'ready' ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <ChairRepairActions chair={w} />
                </div>
              ) : null}
            </Section>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {backLink}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span>
              <ChairTitle chair={titleParts} />
            </span>
            <StatusBadge status={status} />
          </span>
        }
        description={[model?.name, seatSize ? `מידה ${formatSeatSize(seatSize)}` : null].filter(Boolean).join(' · ')}
        actions={
          <>
            <GuardedLink permission="chairs.edit" to={`/wheelchairs/${w.id}/edit`} className={buttonClass('primary')}>
              <Pencil aria-hidden="true" className="size-5" />
              עריכה
            </GuardedLink>
            {phone ? null : (
              <GuardedLink permission="labels.print" to={`/labels?chairs=${w.id}`} className={buttonClass('secondary')}>
                <Printer aria-hidden="true" className="size-5" />
                הדפסת ברקוד
              </GuardedLink>
            )}
            <ChairRepairActions chair={w} />
            <RetireChairButton chair={w} assigned={Boolean(currentAssignment)} />
          </>
        }
      />
      <RetiredNotice chair={w} />
      <OpenRepairBox chair={w} repairs={data.repairs} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="מפרט" icon={null}>
            <Specs
              rows={[
                ['דגם', model?.name ?? '—'],
                [
                  'מידה (רוחב X עומק)',
                  seatSize ? <span key="size" className="ltr-nums">{formatSeatSize(seatSize)}</span> : '—',
                ],
                ['מצב תקינות', conditionLabels[w.condition]],
              ]}
            />
            <h3 className="mt-6 mb-3 font-semibold text-navy-800">פרטים נוספים</h3>
            <Specs
              rows={[
                ['יצרן', orNotEntered(w.manufacturer)],
                ['מספר סידורי', orNotEntered(w.serialNumber && <span key="sn" className="ltr-nums">{w.serialNumber}</span>)],
                ['תאריך רכישה', orNotEntered(w.acquisitionDate && <span key="ad" className="ltr-nums">{formatDate(w.acquisitionDate)}</span>)],
                ['גיל (מחושב)', orNotEntered(w.acquisitionDate && common.years(ageInYears(w.acquisitionDate)))],
                ['משענת רגליים', orNotEntered(w.footrestType && footrestLabels[w.footrestType])],
                ['משענת ידיים', orNotEntered(w.armrestType && armrestLabels[w.armrestType])],
                [
                  'ציוד נלווה',
                  accessories.length ? (
                    <ul key="acc" className="flex flex-wrap gap-1.5 pt-1">
                      {accessories.map((a) => (
                        <li key={a.id} className="rounded-full bg-navy-50 px-2.5 py-0.5 text-sm ring-1 ring-navy-100">
                          {a.name}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    'ללא'
                  ),
                ],
              ]}
            />
            {w.notes ? (
              <div className="mt-4 rounded-lg bg-navy-50 p-3">
                <p className="text-sm text-navy-600">הערות</p>
                <p className="text-navy-900">{w.notes}</p>
              </div>
            ) : null}
          </Section>

          <Section title="היסטוריית תנועות" icon={<History aria-hidden="true" className="size-5 text-teal-700" />}>
            {data.locationHistory.length === 0 ? (
              <p className="text-navy-600">לא נרשמו תנועות לכיסא זה.</p>
            ) : (
              <ol className="space-y-4 border-s-2 border-navy-100 ps-4">
                {data.locationHistory.map((e) => (
                  <li key={e.id} className="relative">
                    <span aria-hidden="true" className="absolute -start-[1.4rem] top-1.5 size-3 rounded-full bg-teal-600 ring-4 ring-white" />
                    <p className="font-medium text-navy-900">
                      {e.fromLocationName ? `${e.fromLocationName} ← ` : ''}
                      {e.toLocationName}
                    </p>
                    <p className="text-sm text-navy-600">
                      <span className="ltr-nums">{formatDateTime(e.at)}</span> · {e.actor}
                      {e.reason ? ` · ${e.reason}` : ''}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title="היסטוריית תיקונים" icon={<Wrench aria-hidden="true" className="size-5 text-teal-700" />}>
            <RepairHistory repairs={data.repairs} />
          </Section>

          <Section title="היסטוריית שיוכים" icon={<UserRound aria-hidden="true" className="size-5 text-teal-700" />}>
            {data.assignmentHistory.length === 0 ? (
              <p className="text-navy-600">הכיסא לא שויך בעבר למטופלים.</p>
            ) : (
              <ul className="divide-y divide-navy-100">
                {data.assignmentHistory.map((a) => (
                  <li key={a.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-navy-900">
                          <Link to={`/patients/${a.patientId}`} className="underline underline-offset-2 hover:text-teal-700">
                            {a.patientDisplayName}
                          </Link>
                        </p>
                        <p className="text-sm text-navy-600">{a.patientDepartmentName}</p>
                      </div>
                      <p className="text-sm text-navy-700">
                        <span className="ltr-nums">{formatDate(a.startedAt)}</span>
                        {' – '}
                        {a.endedAt ? <span className="ltr-nums">{formatDate(a.endedAt)}</span> : <strong>פעיל</strong>}
                      </p>
                    </div>
                    <AssignmentNotes item={a} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="מיקום" icon={<MapPin aria-hidden="true" className="size-5 text-teal-700" />}>
            {w.lifecycle === 'retired' ? (
              <p className="font-medium text-navy-800">לכיסא שהוצא משימוש אין מיקום.</p>
            ) : location ? (
              <>
                <p className="flex items-center gap-2 text-xl font-bold text-navy-950">
                  <PlaceDot color={location.color} className="size-3.5" />
                  <span>
                    {location.type === 'department' ? 'מחלקת ' : ''}
                    {formatPlaceWithFloor(location)}
                  </span>
                </p>
                <p className="mt-2 rounded-lg bg-navy-50 p-3 text-sm text-navy-700">
                  {currentAssignment
                    ? 'הכיסא משויך למטופל/ת, ולכן מיקומו הוא המחלקה של המטופל/ת.'
                    : 'הכיסא אינו משויך, ולכן הוא נמצא במחסן. המחסן נבחר בקליטת הכיסא או בהחזרתו.'}
                </p>
              </>
            ) : (
              <p className="font-medium text-navy-800">לא נבחר מחסן לכיסא זה.</p>
            )}
          </Section>

          <Section title="שיוך נוכחי" icon={<UserRound aria-hidden="true" className="size-5 text-teal-700" />}>
            {currentAssignment ? (
              <>
                <p className="flex flex-wrap items-center gap-2 text-xl font-bold text-navy-950">
                  <Link to={`/patients/${currentAssignment.patientId}`} className="underline underline-offset-2 hover:text-teal-700">
                    {currentAssignment.patientDisplayName}
                  </Link>
                  {currentAssignment.patientLeft ? <LeftTag /> : null}
                </p>
                <p className="text-sm text-navy-600">
                  מחלקת {currentAssignment.patientDepartmentName}
                </p>
                <p className="mt-2 text-sm text-navy-700">
                  משויך מתאריך <span className="ltr-nums">{formatDate(currentAssignment.startedAt)}</span>
                </p>
              </>
            ) : (
              <p className="text-navy-700">הכיסא אינו משויך כרגע למטופל.</p>
            )}
            <div className="mt-4">
              <ChairAssignmentActions detail={data} />
            </div>
          </Section>

          <Section title="קוד QR" icon={<QrCode aria-hidden="true" className="size-5 text-teal-700" />}>
            <ChairQrSection chairId={w.id} assetCode={w.assetCode} qrToken={data.qrToken} />
          </Section>

          <p className="text-xs text-navy-500">
            נוצר: <span className="ltr-nums">{formatDateTime(w.createdAt)}</span> · עודכן:{' '}
            <span className="ltr-nums">{formatDateTime(w.updatedAt)}</span>
          </p>
        </div>
      </div>
    </>
  );
}
