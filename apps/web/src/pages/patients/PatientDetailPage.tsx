import { ASSIGNMENT_MESSAGES, fitLabel } from '@galgalook/shared';
import { ArrowLeftRight, ArrowRight, History, PackageOpen, Pencil, Printer, Accessibility, ClipboardList, ClipboardPlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ActionMenu } from '../../components/ActionMenu.tsx';
import { usePatient } from '../../api/assignments.ts';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useCan } from '../../auth/useCan.ts';
import { useChairRequests } from '../../api/chairRequests.ts';
import { OrderedTag, RequestDialog, RequestRow, RequestSentTag } from '../requests/RequestParts.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { PlaceDot } from '../../components/PlaceColor.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { formatDate } from '../../lib/format.ts';
import { AssignDialog, ReplaceDialog, ReturnDialog, TemporaryChairDialog } from '../assignments/AssignmentDialogs.tsx';
import { TemporaryTag } from '../assignments/TemporaryTag.tsx';
import { useCanOfferNameLabel } from '../assignments/useCanOfferNameLabel.ts';
import { ActionButton } from '../assignments/ChairAssignmentActions.tsx';
import { AssignmentNotes } from '../assignments/history.tsx';
import { PresenceTag } from './PresenceTag.tsx';
import { WaitingTag } from '../assignments/WaitingTag.tsx';
import { NewLabelOffer, PatientDialog } from './PatientDialog.tsx';

function Section({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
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

/**
 * "דף מטופל/ת" (Phase 4a): the chair now, the chair history and the actions –
 * assign, return, replace, name label (computers). Works on phones too.
 */
export function PatientDetailPage() {
  const { id } = useParams();
  const patient = usePatient(id);
  const catalogs = useCatalogs();
  const canAssign = useCan('assignments.manage');
  const canEdit = useCan('patients.edit');
  const canRequest = useCan('requests.create');
  // The requests the user may see (a physiotherapist: their own).
  const requests = useChairRequests({ status: 'all', patientId: id });
  const offerLabel = useCanOfferNameLabel();
  const navigate = useNavigate();
  // The open dialog keeps what it was opened with (the page refreshes after saving while it shows its last step).
  const [open, setOpen] = useState<ReactNode>(null);
  const [moved, setMoved] = useState<Parameters<typeof NewLabelOffer>[0]['patient'] | null>(null);
  const close = () => setOpen(null);

  // Back to the patient's department page (no patients screen since 2026-12-02).
  const backLink = patient.data ? (
    <Link to={`/locations/department/${patient.data.departmentId}`} className="mb-4 inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700">
      <ArrowRight aria-hidden="true" className="size-5" />
      חזרה למחלקת {patient.data.departmentName}
    </Link>
  ) : (
    <Link to="/locations" className="mb-4 inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700">
      <ArrowRight aria-hidden="true" className="size-5" />
      חזרה למחלקות
    </Link>
  );
  if (patient.isPending) return <>{backLink}<LoadingState label="טוען פרטי מטופל/ת…" /></>;
  if (patient.isError) {
    return (
      <>
        {backLink}
        {patient.error instanceof ApiError && patient.error.status === 404 ? (
          <EmptyState title="המטופל/ת לא נמצא/ה" description='ייתכן שהקישור שגוי. אפשר לחפש מטופל/ת במסך "מחלקות".' />
        ) : (
          <ErrorState onRetry={() => void patient.refetch()} />
        )}
      </>
    );
  }

  const p = patient.data;
  const chair = p.currentChair;
  const color = catalogs.data?.locations.find((l) => l.departmentId === p.departmentId)?.color;
  const picked = { id: p.id, displayName: p.displayName, departmentName: p.departmentName };

  return (
    <>
      {backLink}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span>{p.displayName}</span>
            <PresenceTag presence={p.presence} />
            {p.waitingSince && !p.currentChair ? <WaitingTag /> : null}
          </span>
        }
        description={
          <span className="inline-flex items-center gap-1.5">
            {color ? <PlaceDot color={color} /> : null}
            מחלקת {p.departmentName}
          </span>
        }
        actions={
          <>
            {canRequest && p.active && !p.activeRequest ? (
              <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(<RequestDialog patient={picked} onClose={close} />)}>
                <ClipboardPlus aria-hidden="true" className="size-5" />
                בקשה לכיסא
              </button>
            ) : null}
            {/* Secondary actions in ⋮ (4R-f). */}
            {canEdit || offerLabel ? (
              <ActionMenu
                label={`פעולות עבור ${p.displayName}`}
                items={[
                  ...(canEdit
                    ? [{ label: 'עריכה', icon: Pencil, onSelect: () => setOpen(<PatientDialog patient={p} onClose={close} onMovedWithChair={setMoved} />) }]
                    : []),
                  ...(offerLabel ? [{ label: 'מדבקת שם', icon: Printer, onSelect: () => navigate(`/labels?patients=${p.id}`) }] : []),
                ]}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
          <Section title="ציוד נלווה">
            {p.accessories.length === 0 ? (
              <p className="text-navy-700">ללא</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5" data-patient-accessories>
                {p.accessories.map((a) => (
                  <li key={a.id} className="rounded-full bg-navy-50 px-2.5 py-0.5 text-sm ring-1 ring-navy-100">
                    {a.name}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="מתאים ל…">
            <p className="text-navy-800" data-patient-fit-line>
              {fitLabel(p.fit) ?? 'לא נקבע'}
            </p>
          </Section>
          <Section title="הכיסא הנוכחי">
            {chair ? (
              <div className="space-y-3">
                <Link
                  to={`/wheelchairs/${chair.id}`}
                  className="block rounded-lg bg-navy-50 p-3 hover:bg-navy-100"
                  aria-label={`כיסא ${chair.modelName}, מידה ${chair.seatSizeLabel} (${chair.assetCode})`}
                >
                  <span className="block text-xl font-bold text-navy-950">
                    {chair.modelName} · <span className="ltr-nums">{chair.seatSizeLabel}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-navy-700">
                    <span className="ltr-nums">{chair.assetCode}</span>
                    <StatusBadge status={chair.status} />
                  </span>
                </Link>
                {chair.ownership === 'private' ? (
                  // A private chair stays with its owner (4R-e): nothing to return or replace. While it
                  // is in repair the owner may get a temporary institution chair (after the 4R review).
                  <div className="space-y-3">
                    <p className="text-sm text-navy-700">כיסא פרטי של המטופל/ת.</p>
                    {p.temporaryChair ? (
                      <div className="space-y-2" data-temporary-chair>
                        <TemporaryTag />
                        <Link to={`/wheelchairs/${p.temporaryChair.id}`} className="block rounded-lg bg-violet-50/60 p-3 hover:bg-violet-100/60">
                          <span className="block font-bold text-navy-950">
                            {p.temporaryChair.modelName} · <span className="ltr-nums">{p.temporaryChair.seatSizeLabel}</span>
                          </span>
                          <span className="ltr-nums text-navy-700">{p.temporaryChair.assetCode}</span>
                        </Link>
                        {canAssign ? (
                          <ActionButton
                            icon={<PackageOpen aria-hidden="true" className="size-5" />}
                            label="החזרת הכיסא הזמני למחסן"
                            blocked={null}
                            onClick={() => setOpen(<ReturnDialog chair={p.temporaryChair!} patientDisplayName={p.displayName} onClose={close} />)}
                          />
                        ) : null}
                      </div>
                    ) : chair.status === 'in_repair' && canAssign && p.active ? (
                      <ActionButton
                        icon={<Accessibility aria-hidden="true" className="size-5" />}
                        label="שיוך כיסא זמני"
                        blocked={null}
                        onClick={() => setOpen(<TemporaryChairDialog patient={picked} onClose={close} />)}
                      />
                    ) : null}
                  </div>
                ) : canAssign ? (
                <div className="flex flex-wrap gap-2">
                  <ActionButton icon={<PackageOpen aria-hidden="true" className="size-5" />} label="החזרה למחסן" blocked={null}
                    onClick={() => setOpen(<ReturnDialog chair={chair} patientDisplayName={p.displayName} onClose={close} />)}
                  />
                  <ActionButton
                    icon={<ArrowLeftRight aria-hidden="true" className="size-5" />}
                    label="החלפת כיסא"
                    blocked={p.active ? null : ASSIGNMENT_MESSAGES.patientLeft}
                    onClick={() => setOpen(<ReplaceDialog patient={picked} oldChair={chair} onClose={close} />)}
                  />
                </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-navy-700">אין למטופל/ת כיסא כרגע.</p>
                {/* A request nobody answered yet: the tag instead of "שיוך כיסא" (2026-12-01). */}
                {p.active && p.activeRequest && !p.activeRequest.answered ? (
                  <RequestSentTag
                    request={p.activeRequest}
                    patientName={p.displayName}
                    onAssignAnyway={canAssign ? () => setOpen(<AssignDialog patient={picked} onClose={close} />) : undefined}
                  />
                ) : canAssign ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <ActionButton
                      variant="primary"
                      icon={<Accessibility aria-hidden="true" className="size-5" />}
                      label="שיוך כיסא"
                      blocked={p.active ? null : ASSIGNMENT_MESSAGES.patientLeft}
                      onClick={() => setOpen(<AssignDialog patient={picked} onClose={close} />)}
                    />
                    {p.activeRequest?.status === 'ordered' ? <OrderedTag /> : null}
                  </div>
                ) : null}
              </div>
            )}
          </Section>
        </div>

        <div className="space-y-6 lg:col-span-2">
          {requests.data && requests.data.length > 0 ? (
            <Section title="בקשות לכיסא" icon={<ClipboardList aria-hidden="true" className="size-5 text-teal-700" />}>
              <ul className="-mx-4 divide-y divide-navy-100">
                {requests.data.map((r) => (
                  <RequestRow key={r.id} request={r} showPatient={false} />
                ))}
              </ul>
            </Section>
          ) : null}
          <Section title="היסטוריית כיסאות" icon={<History aria-hidden="true" className="size-5 text-teal-700" />}>
            {p.assignments.length === 0 ? (
              <p className="text-navy-600">למטופל/ת לא היה כיסא עד עכשיו.</p>
            ) : (
              <ul className="divide-y divide-navy-100">
                {p.assignments.map((a) => (
                  <li key={a.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link to={`/wheelchairs/${a.wheelchairId}`} className="font-medium text-navy-900 underline underline-offset-2 hover:text-teal-700">
                        <span className="ltr-nums">{a.assetCode}</span> · {a.modelName} · <span className="ltr-nums">{a.seatSizeLabel}</span>
                      </Link>
                      <p className="text-sm text-navy-700">
                        <span className="ltr-nums">{formatDate(a.startedAt)}</span>
                        {' – '}
                        {a.endedAt ? <span className="ltr-nums">{formatDate(a.endedAt)}</span> : <strong>עכשיו</strong>}
                      </p>
                    </div>
                    <AssignmentNotes item={a} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      {open}
      {moved && offerLabel ? <NewLabelOffer patient={moved} onClose={() => setMoved(null)} /> : null}
    </>
  );
}
