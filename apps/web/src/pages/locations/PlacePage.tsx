import { placeTextColor } from '@galgalook/shared';
import { ArrowRight, ChevronLeft, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useWheelchairList } from '../../api/hooks.ts';
import { usePlaces } from '../../api/patients.ts';
import { useCan } from '../../auth/useCan.ts';
import { ChairTitle } from '../../components/ChairTitle.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { useIsPhone } from '../../lib/device.ts';
import { DepartmentBoard } from '../assignments/DepartmentBoard.tsx';
import { PatientDialog } from '../patients/PatientDialog.tsx';

interface PlaceHeader {
  name: string;
  floor: string | null;
  color: string;
  active: boolean;
  locationId: string;
}

interface BannerAction {
  label: string;
  icon: typeof UserPlus;
  onClick: () => void;
}

/** The counts on one line each part, never broken in the middle. */
function Facts({ facts, active }: { facts: string[]; active: boolean }) {
  return (
    <p data-place-facts>
      {facts.map((f, i) => (
        <span key={f} className="whitespace-nowrap">
          {i > 0 ? ' · ' : null}
          {f}
        </span>
      ))}
      {active ? null : <span className="whitespace-nowrap"> · מושבת/ת</span>}
    </p>
  );
}

/**
 * The banner in the place color (text white or dark, whichever reads better).
 * Computer: only the name and the floor in the banner; under it the counts and, on the left,
 * the page's main button. Phone (after the 4R review): the counts and the main button – an icon
 * only – inside the banner, to save room.
 */
function PlaceBanner({ place, facts, action }: { place: PlaceHeader; facts: string[]; action?: BannerAction | null }) {
  const phone = useIsPhone();
  const textColor = placeTextColor(place.color);
  if (phone) {
    const Icon = action?.icon;
    return (
      <div className="mb-4 flex items-center gap-3 rounded-xl px-4 py-3 shadow-sm" style={{ backgroundColor: place.color, color: textColor }} data-place-color={place.color}>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{place.name}</h1>
          {place.floor ? <p>קומה {place.floor}</p> : null}
          <Facts facts={facts} active={place.active} />
        </div>
        {action && Icon ? (
          <button
            type="button"
            aria-label={action.label}
            title={action.label}
            onClick={action.onClick}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-teal-800 shadow hover:bg-teal-50"
          >
            <Icon aria-hidden="true" className="size-6" />
          </button>
        ) : null}
      </div>
    );
  }
  const Icon = action?.icon;
  return (
    <>
      <div className="rounded-xl px-5 py-4 shadow-sm" style={{ backgroundColor: place.color, color: textColor }} data-place-color={place.color}>
        <h1 className="text-2xl font-bold sm:text-3xl">{place.name}</h1>
        {place.floor ? <p className="mt-1">קומה {place.floor}</p> : null}
      </div>
      <div className="mt-3 mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="text-navy-800">
          <Facts facts={facts} active={place.active} />
        </div>
        {action && Icon ? (
          <button type="button" className={buttonClass('primary', 'ms-auto')} onClick={action.onClick}>
            <Icon aria-hidden="true" className="size-5" />
            {action.label}
          </button>
        ) : null}
      </div>
    </>
  );
}

const chairsLabel = (n: number) => (n === 1 ? 'כיסא אחד' : `${n} כיסאות`);
const patientsLabel = (n: number) => (n === 1 ? 'מטופל/ת אחד/ת' : `${n} מטופלים`);

/** A storage room: the chairs kept there (unassigned, also in repair). */
function StorageChairs({ locationId }: { locationId: string }) {
  const chairs = useWheelchairList({ locationId, pageSize: 100 });
  return (
    <section className={cardClass} aria-labelledby="place-chairs">
      <h2 id="place-chairs" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
        הכיסאות במחסן
      </h2>
      {chairs.isPending ? (
        <LoadingState label="טוען כיסאות…" />
      ) : chairs.isError ? (
        <ErrorState onRetry={() => void chairs.refetch()} />
      ) : chairs.data.items.length === 0 ? (
        <EmptyState title="אין כיסאות במחסן" />
      ) : (
        <ul className="divide-y divide-navy-100">
          {chairs.data.items.map((c) => (
            <li key={c.id}>
              <Link to={`/wheelchairs/${c.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-navy-50">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-navy-950">
                    <ChairTitle chair={c} />
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-navy-700">
                    {c.modelName} · <span className="ltr-nums">{c.seatSizeLabel}</span>
                    <StatusBadge status={c.status} />
                  </span>
                </span>
                <ChevronLeft aria-hidden="true" className="size-5 shrink-0 text-navy-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The page of a department or a storage room (from a card on "מחלקות"): the colored
 * title; a department: "הוספת מטופל/ת" and its patients with their chairs (the
 * assignment board on computers); a storage room: its chairs. Phones too. No statistics
 * here (2026-12-02: per-model charts are on the dashboard only).
 */
export function PlacePage() {
  const { kind, id } = useParams();
  const places = usePlaces();
  const canAddPatient = useCan('patients.edit');
  const [adding, setAdding] = useState(false);
  const back = (
    <Link to="/locations" className="mb-1 inline-flex min-h-11 sm:mb-4 items-center gap-1 text-navy-700 hover:text-teal-700">
      <ArrowRight aria-hidden="true" className="size-5" />
      חזרה למחלקות
    </Link>
  );
  if (places.isPending) return <>{back}<LoadingState /></>;
  if (places.isError) return <>{back}<ErrorState onRetry={() => void places.refetch()} /></>;

  if (kind === 'department') {
    const d = places.data.departments.find((x) => x.id === id);
    if (!d) return <>{back}<EmptyState title="המחלקה לא נמצאה" /></>;
    return (
      <>
        {back}
        <PlaceBanner
          place={d}
          facts={[patientsLabel(d.activePatients), chairsLabel(d.chairs)]}
          action={canAddPatient && d.active ? { label: 'הוספת מטופל/ת', icon: UserPlus, onClick: () => setAdding(true) } : null}
        />
        <DepartmentBoard departmentId={d.id} />
        {adding ? <PatientDialog patient={null} fixedDepartmentId={d.id} onClose={() => setAdding(false)} /> : null}
      </>
    );
  }
  const s = kind === 'storage' ? places.data.storageRooms.find((x) => x.id === id) : undefined;
  if (!s) return <>{back}<EmptyState title="המקום לא נמצא" /></>;
  return (
    <>
      {back}
      <PlaceBanner place={{ ...s, locationId: s.id }} facts={[chairsLabel(s.chairs)]} />
      <StorageChairs locationId={s.id} />
    </>
  );
}
