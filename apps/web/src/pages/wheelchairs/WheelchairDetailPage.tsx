import { ageInYears, formatPlaceWithFloor, formatSeatSize } from '@galgalook/shared';
import { RETIRE_ASSIGNED_MESSAGE } from '@galgalook/shared';
import { Archive, ArrowRight, MapPin, Pencil, Printer, QrCode } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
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
import { armrestLabels, common, footrestLabels } from '../../i18n/he.ts';
import { formatDate } from '../../lib/format.ts';
import { useIsPhone } from '../../lib/device.ts';
import { ChairAssignmentActions } from '../assignments/ChairAssignmentActions.tsx';
import { LeftTag } from '../assignments/history.tsx';
import { ChairRepairActions } from '../repairs/RepairParts.tsx';
import { ChairQrSection } from './ChairQrSection.tsx';
import { RetireDialog, RetiredNotice } from './RetireChair.tsx';
import { ChairHistory } from './ChairHistory.tsx';
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu.tsx';
import { Modal, ModalBody } from '../../components/Modal.tsx';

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

export function WheelchairDetailPage() {
  const { id } = useParams();
  const { data, isPending, isError, error, refetch } = useWheelchair(id);
  const phone = useIsPhone();
  const canAssign = useCan('assignments.manage');
  const canEditChairs = useCan('chairs.edit');
  const canPrint = useCan('labels.print');
  const canRetire = useCan('chairs.retire');
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<'qr' | 'retire' | null>(null);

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

  const { wheelchair: w, status, model, seatSize, location, currentAssignment } = data;
  const titleParts = {
    assetCode: w.assetCode,
    lifecycle: w.lifecycle,
    condition: w.condition,
    patient: currentAssignment
      ? { displayName: currentAssignment.patientDisplayName, departmentName: currentAssignment.patientDepartmentName }
      : null,
    location,
    ownership: w.ownership,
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
        <div className="space-y-4">
          <Section title="מפרט" icon={null}>
            <Specs
              rows={[
                ['דגם', model?.name ?? '—'],
                ['מידה', seatSize ? <span key="size" className="ltr-nums">{formatSeatSize(seatSize)}</span> : '—'],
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
          {w.lifecycle === 'retired' || (!canAssign && !canEditChairs && !canPrint) ? null : (
            <Section title="פעולות" icon={null}>
              {canAssign || canEditChairs ? <ChairAssignmentActions detail={data} /> : null}
              {/* "שליחה לתיקון" or "חזר מתיקון" (4R-d); "הדפסת ברקוד" also on a phone (2026-12-07). */}
              <div className="mt-2 flex flex-wrap gap-2">
                {canEditChairs ? <ChairRepairActions chair={w} /> : null}
                {canPrint ? (
                  <button type="button" className={buttonClass('secondary')} onClick={() => navigate(`/labels?chairs=${w.id}`)}>
                    <Printer aria-hidden="true" className="size-5" />
                    הדפסת ברקוד
                  </button>
                ) : null}
              </div>
            </Section>
          )}
        </div>
      </>
    );
  }

  // Computer (4R-f, 2026-12-02): the essentials on top – title, model · size, where it is and with
  // whom, the main actions; the secondary actions in ⋮; details and the history open on click.
  const allExtraRows: Array<[string, ReactNode]> = [
    ['יצרן', w.manufacturer],
    ['מספר סידורי', w.serialNumber && <span key="sn" className="ltr-nums">{w.serialNumber}</span>],
    ['תאריך רכישה', w.acquisitionDate && <span key="ad" className="ltr-nums">{formatDate(w.acquisitionDate)}</span>],
    ['גיל (מחושב)', w.acquisitionDate && common.years(ageInYears(w.acquisitionDate))],
    ['משענת רגליים', w.footrestType && footrestLabels[w.footrestType]],
    ['משענת ידיים', w.armrestType && armrestLabels[w.armrestType]],
    ['הערות', w.notes],
  ];
  const extraRows = allExtraRows.filter((row) => Boolean(row[1]));

  const menuItems: ActionMenuItem[] = [];
  if (canPrint) menuItems.push({ label: 'הדפסת ברקוד', icon: Printer, onSelect: () => navigate(`/labels?chairs=${w.id}`) });
  menuItems.push({ label: 'ברקוד הכיסא', icon: QrCode, onSelect: () => setDialog('qr') });
  if (canRetire && w.lifecycle !== 'retired') {
    menuItems.push({
      label: 'הוצאה משימוש',
      icon: Archive,
      danger: true,
      disabledReason: currentAssignment ? RETIRE_ASSIGNED_MESSAGE : undefined,
      onSelect: () => setDialog('retire'),
    });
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
            <ChairRepairActions chair={w} />
            <ActionMenu label={`פעולות נוספות עבור ${w.assetCode}`} items={menuItems} />
          </>
        }
      />
      <RetiredNotice chair={w} />

      <div className="max-w-4xl space-y-4">
        <section className={`${cardClass} space-y-3 p-4 sm:p-6`} aria-label="מיקום ושיוך" data-chair-where>
          {w.lifecycle === 'retired' ? (
            <p className="font-medium text-navy-800">לכיסא שהוצא משימוש אין מיקום.</p>
          ) : (
            locationText ?? <p className="font-medium text-navy-800">לא נבחר מחסן לכיסא זה.</p>
          )}
          {currentAssignment ? (
            <p className="flex flex-wrap items-center gap-2 text-lg text-navy-900">
              <span>
                משויך ל
                <Link to={`/patients/${currentAssignment.patientId}`} className="font-semibold underline underline-offset-2 hover:text-teal-700">
                  {currentAssignment.patientDisplayName}
                </Link>
              </span>
              {currentAssignment.patientLeft ? <LeftTag /> : null}
            </p>
          ) : null}
          <ChairAssignmentActions detail={data} />
        </section>

        {extraRows.length ? (
          <details className={`${cardClass} group p-4 sm:p-6`} data-chair-details>
            <summary className="cursor-pointer text-lg font-bold text-navy-950">פרטים נוספים</summary>
            <div className="mt-4">
              <Specs rows={extraRows} />
            </div>
          </details>
        ) : null}

        <details className={`${cardClass} p-4 sm:p-6`} data-chair-history-section>
          <summary className="cursor-pointer text-lg font-bold text-navy-950">היסטוריה</summary>
          <div className="mt-4">
            <ChairHistory detail={data} />
          </div>
        </details>
      </div>

      {dialog === 'qr' ? (
        <Modal open onClose={() => setDialog(null)} title={`ברקוד של ${w.assetCode}`}>
          <ModalBody className="pb-4">
            <ChairQrSection chairId={w.id} assetCode={w.assetCode} qrToken={data.qrToken} />
          </ModalBody>
        </Modal>
      ) : null}
      {dialog === 'retire' ? <RetireDialog chair={w} onClose={() => setDialog(null)} /> : null}
    </>
  );
}
