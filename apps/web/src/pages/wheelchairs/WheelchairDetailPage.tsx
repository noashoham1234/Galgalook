import { ageInYears } from '@galgalook/shared';
import { ArrowRight, History, MapPin, Pencil, Printer, QrCode, UserRound, Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useWheelchair } from '../../api/hooks.ts';
import { NotFoundError } from '../../api/types.ts';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { armrestLabels, common, conditionLabels, footrestLabels, locationTypeLabels } from '../../i18n/he.ts';
import { formatDate, formatDateTime, formatRelative } from '../../lib/format.ts';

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

function PlannedAction({ icon, label, phase }: { icon: ReactNode; label: string; phase: number }) {
  return (
    <button type="button" disabled className={buttonClass('secondary')} title={`יתווסף בשלב ${phase}`}>
      {icon}
      {label}
      <span className="text-xs text-navy-500">(שלב {phase})</span>
    </button>
  );
}

export function WheelchairDetailPage() {
  const { id } = useParams();
  const { data, isPending, isError, error, refetch } = useWheelchair(id);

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

  const { wheelchair: w, status, model, category, accessories, lastReportedLocation, currentAssignment } = data;

  return (
    <>
      {backLink}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="ltr-nums">{w.assetCode}</span>
            <StatusBadge status={status} />
          </span>
        }
        description={model ? `${model.name} · ${model.manufacturer}` : undefined}
        actions={
          <>
            <Link to={`/wheelchairs/${w.id}/edit`} className={buttonClass('primary')}>
              <Pencil aria-hidden="true" className="size-5" />
              עריכה
            </Link>
            <PlannedAction icon={<Printer aria-hidden="true" className="size-5" />} label="הדפסת מדבקה" phase={3} />
            <PlannedAction icon={<Wrench aria-hidden="true" className="size-5" />} label="דיווח תקלה" phase={4} />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="מפרט" icon={null}>
            <Specs
              rows={[
                ['קטגוריה', category?.name ?? '—'],
                ['דגם', model?.name ?? '—'],
                ['יצרן', model?.manufacturer ?? '—'],
                ['רוחב מושב', <span key="w" className="ltr-nums">{`${w.seatWidthCm} ס"מ`}</span>],
                ['עומק מושב', <span key="d" className="ltr-nums">{`${w.seatDepthCm} ס"מ`}</span>],
                ['משענת רגליים', footrestLabels[w.footrestType]],
                ['משענת ידיים', armrestLabels[w.armrestType]],
                ['מצב תקינות', conditionLabels[w.condition]],
                ['תאריך רכישה', formatDate(w.acquisitionDate)],
                ['גיל (מחושב)', common.years(ageInYears(w.acquisitionDate))],
                ['מספר סידורי', w.serialNumber ? <span key="sn" className="ltr-nums">{w.serialNumber}</span> : '—'],
                [
                  'אביזרים',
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

          <Section title="היסטוריית מיקומים" icon={<History aria-hidden="true" className="size-5 text-teal-700" />}>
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

          <Section title="היסטוריית שיוכים" icon={<UserRound aria-hidden="true" className="size-5 text-teal-700" />}>
            {data.assignmentHistory.length === 0 ? (
              <p className="text-navy-600">הכיסא לא שויך בעבר למטופלים.</p>
            ) : (
              <ul className="divide-y divide-navy-100">
                {data.assignmentHistory.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-medium text-navy-900">{a.patientDisplayName}</p>
                      <p className="text-sm text-navy-600">{a.patientDepartmentName}</p>
                    </div>
                    <p className="text-sm text-navy-700">
                      <span className="ltr-nums">{formatDate(a.startedAt)}</span>
                      {' – '}
                      {a.endedAt ? <span className="ltr-nums">{formatDate(a.endedAt)}</span> : <strong>פעיל</strong>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="מיקום מדווח אחרון" icon={<MapPin aria-hidden="true" className="size-5 text-teal-700" />}>
            {lastReportedLocation ? (
              <>
                <p className="text-xl font-bold text-navy-950">{lastReportedLocation.name}</p>
                <p className="text-sm text-navy-600">{locationTypeLabels[lastReportedLocation.type]}</p>
                {w.lastReportedAt ? (
                  <p className="mt-2 text-sm text-navy-700">
                    דווח {formatRelative(w.lastReportedAt)} (<span className="ltr-nums">{formatDateTime(w.lastReportedAt)}</span>)
                  </p>
                ) : null}
              </>
            ) : (
              <p className="font-medium text-navy-800">לא דווח מיקום לכיסא זה.</p>
            )}
            <p className="mt-3 rounded-lg bg-navy-50 p-3 text-sm text-navy-700">
              זהו המיקום האחרון שנרשם במערכת, ולא מיקום בזמן אמת.
            </p>
          </Section>

          <Section title="שיוך נוכחי" icon={<UserRound aria-hidden="true" className="size-5 text-teal-700" />}>
            {currentAssignment ? (
              <>
                <p className="text-xl font-bold text-navy-950">{currentAssignment.patientDisplayName}</p>
                <p className="text-sm text-navy-600">
                  <span className="ltr-nums">{currentAssignment.patientInternalId}</span> · {currentAssignment.patientDepartmentName}
                </p>
                <p className="mt-2 text-sm text-navy-700">
                  משויך מתאריך <span className="ltr-nums">{formatDate(currentAssignment.startedAt)}</span>
                </p>
                <p className="mt-3 text-xs text-navy-500">
                  החל משלב 2, פרטי מטופל יוצגו רק למשתמשים בעלי הרשאה מתאימה.
                </p>
              </>
            ) : (
              <p className="text-navy-700">הכיסא אינו משויך כרגע למטופל.</p>
            )}
            <div className="mt-4">
              <PlannedAction icon={<UserRound aria-hidden="true" className="size-5" />} label={currentAssignment ? 'החזרה / החלפה' : 'שיוך למטופל'} phase={4} />
            </div>
          </Section>

          <Section title="קוד QR" icon={<QrCode aria-hidden="true" className="size-5 text-teal-700" />}>
            <p className="text-navy-700">קוד QR ומדבקה להדפסה ייווצרו בשלב 3.</p>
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
