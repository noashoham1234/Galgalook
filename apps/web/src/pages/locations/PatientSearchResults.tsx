import { sortPatients, type PatientSort } from '@galgalook/shared';
import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { usePatients } from '../../api/patients.ts';
import { PatientFacts, PatientSortSelect } from '../../components/PatientFacts.tsx';
import { PlaceDot } from '../../components/PlaceColor.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { cardClass } from '../../components/ui.ts';
import { PresenceTag } from '../patients/PresenceTag.tsx';
import { WaitingTag } from '../assignments/WaitingTag.tsx';

/**
 * "חיפוש מטופל/ת" on "מחלקות" (2026-12-02, instead of the patients screen): every patient
 * whose name matches, in all departments (also expected ones and those who left), with the
 * department and the chair. A row opens the patient page.
 */
export function PatientSearchResults({ q }: { q: string }) {
  const patients = usePatients({ q, status: 'all' });
  const catalogs = useCatalogs();
  const colorOf = (departmentId: string) => catalogs.data?.locations.find((l) => l.departmentId === departmentId)?.color;
  const [sort, setSort] = useState<PatientSort>('name');
  return (
    <section className={cardClass} aria-label="תוצאות החיפוש" aria-busy={patients.isFetching}>
      <div className="flex justify-end border-b border-navy-100 px-4 py-2">
        <PatientSortSelect value={sort} onChange={setSort} />
      </div>
      {patients.isPending ? (
        <LoadingState label="מחפשים…" />
      ) : patients.isError ? (
        <ErrorState onRetry={() => void patients.refetch()} />
      ) : patients.data.length === 0 ? (
        <EmptyState title="לא נמצאו מטופלים" description="נסו לשנות את החיפוש." />
      ) : (
        <ul className="divide-y divide-navy-100">
          {sortPatients(patients.data, sort).map((p) => {
            const color = colorOf(p.departmentId);
            return (
              <li key={p.id}>
                <Link to={`/patients/${p.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-navy-50" data-patient-result={p.displayName}>
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-lg font-semibold text-navy-950">
                      {p.displayName}
                      <PresenceTag presence={p.presence} />
                      {p.waitingSince && !p.currentChair ? <WaitingTag /> : null}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 text-navy-700">
                      <span className="inline-flex items-center gap-1.5">
                        {color ? <PlaceDot color={color} /> : null}
                        מחלקת {p.departmentName}
                      </span>
                    </span>
                    <PatientFacts patient={p} />
                  </span>
                  <ChevronLeft aria-hidden="true" className="size-5 shrink-0 text-navy-400" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
