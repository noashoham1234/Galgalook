import type { Condition } from '@galgalook/shared';

const endConditionText: Record<Condition, string> = {
  ready: 'הוחזר תקין',
  in_repair: 'הוחזר – צריך תיקון',
};

/** "עזב/ה את המוסד" – the same grey tag as in the patients list. */
export function LeftTag() {
  return (
    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 ring-inset">
      עזב/ה את המוסד
    </span>
  );
}

/** Who assigned / returned, the notes and the answer at the return – in the chair's and the patient's history. */
export function AssignmentNotes({
  item,
}: {
  item: { assignedBy: string; endedBy: string | null; endedAt: string | null; startNote: string | null; endNote: string | null; endCondition: Condition | null };
}) {
  return (
    <div className="mt-1 space-y-0.5 text-sm text-navy-700">
      <p>
        שויך על ידי {item.assignedBy}
        {item.startNote ? <> · הערה: {item.startNote}</> : null}
      </p>
      {item.endedAt ? (
        <p>
          {item.endCondition ? endConditionText[item.endCondition] : 'הוחזר'}
          {item.endedBy ? <> על ידי {item.endedBy}</> : null}
          {item.endNote ? <> · {item.endCondition === 'in_repair' ? 'לתיקון' : 'הערה'}: {item.endNote}</> : null}
        </p>
      ) : null}
    </div>
  );
}
