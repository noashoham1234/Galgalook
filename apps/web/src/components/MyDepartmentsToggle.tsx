import type { MyDepartments } from '../lib/myDepartments.ts';

/** Two big buttons: "המחלקות שלי" / "כל המחלקות" (only when the toggle is offered). */
export function MyDepartmentsToggle({ state }: { state: MyDepartments }) {
  if (!state.available) return null;
  const option = (value: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={state.mine === value}
      onClick={() => state.setMine(value)}
      className={`min-h-11 rounded-lg px-4 font-medium ${
        state.mine === value ? 'bg-navy-900 text-white' : 'bg-white text-navy-800 ring-1 ring-navy-200 ring-inset hover:bg-navy-50'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="אילו מחלקות להציג" data-my-departments className="inline-flex gap-1 rounded-xl bg-navy-50 p-1">
      {option(true, 'המחלקות שלי')}
      {option(false, 'כל המחלקות')}
    </div>
  );
}
