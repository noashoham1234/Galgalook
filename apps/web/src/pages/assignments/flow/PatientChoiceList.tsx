import type { PatientListItem } from '@galgalook/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { usePatients } from '../../../api/patients.ts';
import { SearchField } from '../../../components/SearchField.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../../components/States.tsx';

/**
 * Patients as big cards (after the "one door" review, 2026-12-09): the name large, and one short line
 * – the department and the chair now. Search on top; patients in the institution only. Used by
 * "בקשה לכיסא" ("לאיזה מטופל/ת הבקשה?").
 */
export function PatientChoiceList({
  selected,
  onSelect,
  error,
  selectedId,
}: {
  selected: PatientListItem | null;
  /** Chosen by id (the caller keeps a smaller shape). */
  selectedId?: string;
  onSelect: (p: PatientListItem) => void;
  /** "יש לבחור מטופל/ת" after "הבא" without a choice. */
  error?: string | null;
}) {
  const [q, setQ] = useState<string | undefined>(undefined);
  const patients = usePatients({ q, status: 'active' });
  const list = patients.data ?? [];
  return (
    <div className="space-y-3">
      <SearchField label="חיפוש מטופל/ת" placeholder="חיפוש לפי שם" value={q} onChange={setQ} />
      {error ? (
        <p role="alert" data-invalid="true" tabIndex={-1} className="font-medium text-red-700">
          {error}
        </p>
      ) : null}
      {patients.isPending || !patients.isFetchedAfterMount ? (
        <LoadingState label="טוען מטופלים…" />
      ) : patients.isError ? (
        <ErrorState onRetry={() => void patients.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState title="לא נמצאו מטופלים" description="נסו לשנות את החיפוש." />
      ) : (
        <ul role="radiogroup" aria-label="מטופלים" className="space-y-2">
          {list.map((p) => {
            const on = (selected?.id ?? selectedId) === p.id;
            return (
              <li key={p.id} role="none">
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onSelect(p)}
                  data-patient-choice={p.displayName}
                  className={`flex min-h-16 w-full items-start gap-3 rounded-xl border-2 px-4 py-3 text-start ${
                    on ? 'border-teal-700 bg-teal-50' : 'border-navy-100 bg-white hover:border-navy-300'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1 flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-navy-300'}`}
                  >
                    {on ? <Check className="size-4" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold text-navy-950">{p.displayName}</span>
                    <span className="block text-sm text-navy-700">
                      מחלקת {p.departmentName} ·{' '}
                      {p.currentChair ? (
                        <>
                          <span className="ltr-nums">{p.currentChair.assetCode}</span> {p.currentChair.modelName}{' '}
                          <span className="ltr-nums whitespace-nowrap">{p.currentChair.seatSizeLabel}</span>
                        </>
                      ) : (
                        'אין כיסא'
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
