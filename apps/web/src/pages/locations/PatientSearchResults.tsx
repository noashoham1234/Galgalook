import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { usePatients } from '../../api/patients.ts';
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
  return (
    <section className={cardClass} aria-label="תוצאות החיפוש" aria-busy={patients.isFetching}>
      {patients.isPending ? (
        <LoadingState label="מחפשים…" />
      ) : patients.isError ? (
        <ErrorState onRetry={() => void patients.refetch()} />
      ) : patients.data.length === 0 ? (
        <EmptyState title="לא נמצאו מטופלים" description="נסו לשנות את החיפוש." />
      ) : (
        <ul className="divide-y divide-navy-100">
          {patients.data.map((p) => {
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
                      <span aria-hidden="true">·</span>
                      {p.currentChair ? (
                        <span className="whitespace-nowrap">
                          {p.currentChair.modelName} · <span className="ltr-nums">{p.currentChair.seatSizeLabel}</span>
                        </span>
                      ) : (
                        <span className="text-navy-500">ללא כיסא</span>
                      )}
                    </span>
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
