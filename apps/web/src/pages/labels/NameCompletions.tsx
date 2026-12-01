import { formatPatientName, type NameLabelPatient } from '@galgalook/shared';
import { AlertTriangle, Languages, Save } from 'lucide-react';
import { useId } from 'react';
import { ApiError } from '../../api/http.ts';
import { useSavePatientNames } from '../../api/institution.ts';
import { useCan } from '../../auth/useCan.ts';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { completedPatient, LABELS, partsToCheck, suggest, uncheckedParts, type Completions, type NamePart, type NameValues } from '../../labels/nameCompletion.ts';

function CompletionRow({
  patient,
  typed,
  onChange,
}: {
  patient: NameLabelPatient;
  typed: Partial<NameValues>;
  onChange: (part: NamePart, value: string) => void;
}) {
  const id = useId();
  const canSave = useCan('patients.edit');
  const save = useSavePatientNames();
  const toast = useToast();
  const parts = partsToCheck(patient);
  const unchecked = new Set(uncheckedParts(patient));
  const done = completedPatient(patient, typed);
  const fromEnglish = parts.some((p) => !p.endsWith('En'));

  const saveToPatient = async () => {
    const names = Object.fromEntries(parts.map((p) => [p, done[p] ?? ''])) as Partial<NameValues>;
    try {
      await save.mutateAsync({ id: patient.id, names });
      toast.show(`השם של ${done.displayName} נשמר`, 'success');
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'השמירה נכשלה. נסו שוב.', 'error');
    }
  };

  return (
    <li className="space-y-3 py-4" aria-labelledby={`${id}-name`}>
      <p id={`${id}-name`} className="font-semibold text-navy-950">
        {formatPatientName(patient)}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {parts.map((part) => {
          const english = part.endsWith('En');
          return (
            <div key={part} className="flex flex-col gap-1">
              <label htmlFor={`${id}-${part}`} className="font-medium text-navy-900">
                {LABELS[part]}
              </label>
              <input
                id={`${id}-${part}`}
                dir={english ? 'ltr' : 'rtl'}
                className={`${inputClass} text-right ${english ? '' : 'border-amber-400'}`}
                value={typed[part] ?? suggest(patient, part)}
                onChange={(e) => onChange(part, e.target.value)}
                aria-describedby={`${id}-${part}-hint`}
              />
              <p id={`${id}-${part}-hint`} className={`text-sm ${english ? 'text-navy-600' : 'font-medium text-amber-800'}`}>
                {unchecked.has(part)
                  ? 'הוצע אוטומטית ועוד לא נבדק – כדאי לבדוק'
                  : english
                    ? 'הוצע אוטומטית, אפשר לתקן'
                    : 'הצעה מתעתיק מאנגלית – פחות מדויקת. כדאי לבדוק ולתקן.'}
              </p>
            </div>
          );
        })}
      </div>
      {canSave ? (
        <button type="button" className={buttonClass('secondary')} onClick={() => void saveToPatient()} disabled={save.isPending}>
          <Save aria-hidden="true" className="size-5" />
          שמירה למטופל/ת
        </button>
      ) : null}
      {fromEnglish ? <span className="sr-only">יש כאן הצעה בעברית שכדאי לבדוק.</span> : null}
    </li>
  );
}

/**
 * Before printing: a name part missing in one language is completed by
 * transliteration, shown here for checking, and can be saved to the patient.
 * The labels always print what is shown here.
 */
export function NameCompletions({
  patients,
  completions,
  onChange,
}: {
  patients: NameLabelPatient[];
  completions: Completions;
  onChange: (patientId: string, part: NamePart, value: string) => void;
}) {
  const incomplete = patients.filter((p) => partsToCheck(p).length > 0);
  if (incomplete.length === 0) return null;
  const hebrewSuggestions = incomplete.some((p) => partsToCheck(p).some((part) => !part.endsWith('En')));
  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="completions-title">
      <h2 id="completions-title" className="flex items-center gap-2 text-lg font-bold text-navy-950">
        <Languages aria-hidden="true" className="size-5 text-teal-700" />
        השלמות שם לבדיקה לפני ההדפסה
      </h2>
      <p className="mt-1 text-navy-700">
        ל-{incomplete.length === 1 ? 'מטופל/ת אחד/ת' : `${incomplete.length} מטופלים`} יש שם שהושלם בתעתיק ועוד לא נבדק. בדקו, תקנו אם צריך, ואפשר
        לשמור למטופל/ת.
      </p>
      {hebrewSuggestions ? (
        <p role="note" className="mt-3 flex gap-2 rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          תעתיק מאנגלית לעברית פחות מדויק. השדות המסומנים בצהוב הם הצעה בלבד – כדאי לבדוק אותם לפני ההדפסה.
        </p>
      ) : null}
      <ul className="divide-y divide-navy-100">
        {incomplete.map((p) => (
          <CompletionRow key={p.id} patient={p} typed={completions[p.id] ?? {}} onChange={(part, value) => onChange(p.id, part, value)} />
        ))}
      </ul>
    </section>
  );
}
