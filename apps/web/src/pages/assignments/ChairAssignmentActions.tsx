import { ASSIGNMENT_MESSAGES, formatSeatSize, type WheelchairDetail } from '@galgalook/shared';
import { ArrowLeftRight, PackageOpen, Accessibility } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useCan } from '../../auth/useCan.ts';
import { buttonClass } from '../../components/ui.ts';
import { AssignDialog, ReplaceDialog, ReturnDialog } from './AssignmentDialogs.tsx';

/** A button that may be greyed out with the reason under it (also read by screen readers). */
export function ActionButton({
  icon,
  label,
  blocked,
  onClick,
  variant = 'secondary',
}: {
  icon: ReactNode;
  label: string;
  blocked: string | null;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <>
      <button type="button" className={buttonClass(variant)} disabled={Boolean(blocked)} onClick={onClick}>
        {icon}
        {label}
        {blocked ? <span className="sr-only"> – {blocked}</span> : null}
      </button>
      {blocked ? <BlockedHint text={blocked} /> : null}
    </>
  );
}

/**
 * Why a button is greyed out. In a row of buttons (flex-wrap) it takes its own full-width
 * line under them, so the buttons keep one height and the text never leaves the screen.
 */
export function BlockedHint({ text }: { text: string }) {
  return (
    <p aria-hidden="true" className="basis-full text-sm text-navy-600">
      {text}
    </p>
  );
}

/**
 * The chair page: "שיוך למטופל/ת" for an unassigned chair, "החזרה למחסן" and
 * "החלפת כיסא" for an assigned one. Roles without assignments.manage see no buttons at all.
 */
export function ChairAssignmentActions({ detail }: { detail: WheelchairDetail }) {
  const allowed = useCan('assignments.manage');
  // The dialog keeps what it was opened with: after saving, the page refreshes
  // (the chair is then assigned / back in storage) while the dialog still shows its last step.
  const [open, setOpen] = useState<ReactNode>(null);
  const { wheelchair: w, currentAssignment: a } = detail;
  const close = () => setOpen(null);

  let buttons: ReactNode = null;
  if (w.lifecycle !== 'retired' && !a) {
    const chair = {
      id: w.id,
      assetCode: w.assetCode,
      modelName: detail.model?.name ?? '',
      seatSizeLabel: detail.seatSize ? formatSeatSize(detail.seatSize) : '',
      locationName: detail.location?.name ?? null,
    };
    buttons = (
      <ActionButton
        variant="primary"
        icon={<Accessibility aria-hidden="true" className="size-5" />}
        label="שיוך למטופל/ת"
        blocked={w.condition === 'in_repair' ? ASSIGNMENT_MESSAGES.chairInRepair : null}
        onClick={() => setOpen(<AssignDialog chair={chair} onClose={close} />)}
      />
    );
  } else if (w.lifecycle !== 'retired' && a && w.ownership === 'private') {
    // A private chair stays with its owner (4R-e): nothing to return or replace.
    buttons = null;
  } else if (w.lifecycle !== 'retired' && a) {
    const patient = { id: a.patientId, displayName: a.patientDisplayName, departmentName: a.patientDepartmentName };
    const chair = { id: w.id, assetCode: w.assetCode };
    buttons = (
      <>
        <ActionButton
          icon={<PackageOpen aria-hidden="true" className="size-5" />}
          label="החזרה למחסן"
          blocked={null}
          onClick={() => setOpen(<ReturnDialog chair={chair} patientDisplayName={a.patientDisplayName} onClose={close} />)}
        />
        <ActionButton
          icon={<ArrowLeftRight aria-hidden="true" className="size-5" />}
          label="החלפת כיסא למטופל/ת"
          blocked={a.patientLeft ? ASSIGNMENT_MESSAGES.patientLeft : null}
          onClick={() => setOpen(<ReplaceDialog patient={patient} oldChair={chair} onClose={close} />)}
        />
      </>
    );
  }
  // The dialog always sits in the same place, so it is not restarted when the buttons change.
  return (
    <>
      {allowed && buttons ? <div className="flex flex-wrap gap-2">{buttons}</div> : null}
      {open}
    </>
  );
}
