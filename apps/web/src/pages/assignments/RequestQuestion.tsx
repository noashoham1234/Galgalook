import { urgencyLabel, type PatientActiveRequest } from '@galgalook/shared';

/**
 * The patient has an active chair request (4d): ask to mark it "התקבל" with this
 * chair (checked by default), and warn mildly when the chair is not the requested
 * model + size. A suggestion only – the decision is the user's.
 */
export function RequestQuestion({
  request,
  chair,
  receive,
  onReceive,
}: {
  request: PatientActiveRequest;
  chair: { modelName: string; seatSizeLabel: string };
  receive: boolean;
  onReceive: (v: boolean) => void;
}) {
  const matches = chair.modelName === request.modelName && chair.seatSizeLabel === request.seatSizeLabel;
  return (
    <div className="space-y-2 rounded-lg border border-navy-200 p-3">
      <p className="text-navy-800">
        למטופל/ת יש בקשה פתוחה לכיסא <strong>{request.modelName}</strong> · <span className="ltr-nums">{request.seatSizeLabel}</span> (
        {urgencyLabel(request.urgency)}).
      </p>
      {matches ? null : (
        <p role="note" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950 ring-1 ring-amber-200">
          הדגם או המידה של הכיסא שנבחר שונים מהבקשה. אפשר להמשיך.
        </p>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-navy-900">
        <input type="checkbox" className="size-5 accent-teal-700" checked={receive} onChange={(e) => onReceive(e.target.checked)} />
        לסמן את הבקשה כ"התקבל"
      </label>
    </div>
  );
}

