import { placeTextColor, type ModelCount } from '@galgalook/shared';
import { ArrowRight, ChevronLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { useWheelchairList } from '../../api/hooks.ts';
import { usePlaces } from '../../api/patients.ts';
import { ChairTitle } from '../../components/ChairTitle.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { cardClass } from '../../components/ui.ts';
import { DepartmentBoard } from '../assignments/DepartmentBoard.tsx';
import { PlaceModelChart } from './PlaceModelChart.tsx';

interface PlaceHeader {
  name: string;
  floor: string | null;
  color: string;
  active: boolean;
  locationId: string;
  byModel: ModelCount[];
}

/** The title in the place color (text white or dark, whichever reads better), with the floor when entered. */
function ColoredTitle({ place, kindWord, facts }: { place: PlaceHeader; kindWord: string; facts: string }) {
  return (
    <div className="mb-6 rounded-xl px-5 py-4 shadow-sm" style={{ backgroundColor: place.color, color: placeTextColor(place.color) }} data-place-color={place.color}>
      <p className="text-sm font-medium">{kindWord}</p>
      <h1 className="text-2xl font-bold sm:text-3xl">{place.name}</h1>
      <p className="mt-1">
        {place.floor ? <>קומה {place.floor} · </> : null}
        {facts}
        {place.active ? null : ' · מושבת/ת'}
      </p>
    </div>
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
 * The page of a department or a storage room (from a card on "מחלקות ומיקומים"):
 * the colored title; a department: its assignment board (patients, free chairs,
 * "מחסנים") and chairs per model; a storage room: its chairs and chairs per model. Phones too.
 */
export function PlacePage() {
  const { kind, id } = useParams();
  const places = usePlaces();
  const back = (
    <Link to="/locations" className="mb-4 inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700">
      <ArrowRight aria-hidden="true" className="size-5" />
      חזרה למחלקות ומיקומים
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
        <ColoredTitle place={d} kindWord="מחלקה" facts={`${patientsLabel(d.activePatients)} · ${chairsLabel(d.chairs)}`} />
        <DepartmentBoard departmentId={d.id} />
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <PlaceModelChart byModel={d.byModel} description="הכיסאות של מטופלי המחלקה (גם בתיקון), לפי דגם." />
        </div>
      </>
    );
  }
  const s = kind === 'storage' ? places.data.storageRooms.find((x) => x.id === id) : undefined;
  if (!s) return <>{back}<EmptyState title="המקום לא נמצא" /></>;
  return (
    <>
      {back}
      <ColoredTitle place={{ ...s, locationId: s.id }} kindWord="מחסן" facts={chairsLabel(s.chairs)} />
      <div className="grid gap-6 lg:grid-cols-2">
        <StorageChairs locationId={s.id} />
        <PlaceModelChart byModel={s.byModel} description="הכיסאות שבמחסן (גם בתיקון), לפי דגם." />
      </div>
    </>
  );
}
