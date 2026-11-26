import type { WheelchairQuery } from '@galgalook/shared';
import { ChevronLeft, Plus, QrCode, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useCatalogs, useWheelchairList } from '../../api/hooks.ts';
import { GuardedLink } from '../../auth/permissions.tsx';
import { useCan, useDeniedHint } from '../../auth/useCan.ts';
import { useIsPhone } from '../../lib/device.ts';
import type { WheelchairListItem } from '../../api/types.ts';
import { PageHeader } from '../../components/PageHeader.tsx';
import { Pagination } from '../../components/Pagination.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { ChairTitle } from '../../components/ChairTitle.tsx';
import { sortOptions } from '../../i18n/he.ts';
import { buildFilterChips } from '../../lib/activeFilters.ts';
import {
  CLEAR_ALL_FILTERS,
  countAdvancedFilters,
  parseWheelchairQuery,
  toSearchParams,
} from '../../lib/wheelchairQueryParams.ts';
import { StatusFilter, WheelchairFilters } from './WheelchairFilters.tsx';

// ---------- Selection (for printing QR labels) ----------

interface Selection {
  selected: ReadonlySet<string>;
  toggle: (id: string) => void;
  setMany: (ids: string[], on: boolean) => void;
  clear: () => void;
}

/**
 * Selected chair ids. Kept while paging or filtering, so chairs can be picked
 * from several pages; reset when leaving the screen.
 */
function useSelection(): Selection {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  return {
    selected,
    toggle: (id) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    setMany: (ids, on) =>
      setSelected((prev) => {
        const next = new Set(prev);
        for (const id of ids) {
          if (on) next.add(id);
          else next.delete(id);
        }
        return next;
      }),
    clear: () => setSelected(new Set()),
  };
}

function selectedCountLabel(n: number): string {
  return n === 1 ? 'נבחר כיסא אחד' : `נבחרו ${n} כיסאות`;
}

const checkboxClass = 'size-5 cursor-pointer accent-teal-700';

function SelectPageCheckbox({ items, selection }: { items: WheelchairListItem[]; selection: Selection }) {
  const ref = useRef<HTMLInputElement>(null);
  const onPage = items.filter((i) => selection.selected.has(i.id)).length;
  const all = items.length > 0 && onPage === items.length;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = onPage > 0 && !all;
  }, [onPage, all]);
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-navy-900">
      <input
        ref={ref}
        type="checkbox"
        className={checkboxClass}
        checked={all}
        onChange={() => selection.setMany(items.map((i) => i.id), !all)}
      />
      בחר הכול בעמוד
    </label>
  );
}

function RowCheckbox({ item, selection }: { item: WheelchairListItem; selection: Selection }) {
  return (
    <input
      type="checkbox"
      className={checkboxClass}
      aria-label={`בחירת ${item.assetCode}`}
      checked={selection.selected.has(item.id)}
      onChange={() => selection.toggle(item.id)}
    />
  );
}

function SelectionBar({ selection }: { selection: Selection }) {
  const navigate = useNavigate();
  const count = selection.selected.size;

  const canPrint = useCan('labels.print');
  const deniedHint = useDeniedHint();
  // The print screen gets the selected chairs in its address.
  const printLabels = () => navigate(`/labels?chairs=${[...selection.selected].join(',')}`);

  return (
    <div
      hidden={count === 0}
      className="sticky bottom-20 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-white/95 p-3 shadow-lg backdrop-blur lg:bottom-4"
    >
      <p className="me-auto font-semibold text-navy-950">{selectedCountLabel(count)}</p>
      <button type="button" className={buttonClass('ghost')} onClick={selection.clear}>
        <X aria-hidden="true" className="size-5" />
        ניקוי בחירה
      </button>
      <button type="button" className={buttonClass('primary')} onClick={printLabels} disabled={!canPrint}>
        <QrCode aria-hidden="true" className="size-5" />
        הדפסת מדבקות QR
        {canPrint ? null : <span className="sr-only"> – {deniedHint}</span>}
      </button>
      {canPrint ? null : (
        <p aria-hidden="true" className="w-full text-end text-xs text-navy-600">
          {deniedHint}
        </p>
      )}
    </div>
  );
}

// ---------- Results ----------

/**
 * One list layout for desktop and phone: a large title
 * ("WC-000005 – patient – department") and one line of details below it.
 * Optional details (manufacturer, age, armrests, accessories, serial number)
 * appear only on the chair page.
 */
function ResultsList({ items, selection, selectable }: { items: WheelchairListItem[]; selection: Selection; selectable: boolean }) {
  return (
    <ul className="divide-y divide-navy-100" aria-label="רשימת כיסאות גלגלים">
      {items.map((item) => (
        <li key={item.id} className={`flex items-stretch ${selection.selected.has(item.id) ? 'bg-teal-50/70' : ''}`}>
          {/* Checkbox sits outside the link so clicking it never opens the chair. */}
          {selectable ? (
            <div className="flex items-center ps-4">
              <RowCheckbox item={item} selection={selection} />
            </div>
          ) : null}
          <Link
            to={`/wheelchairs/${item.id}`}
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-4 hover:bg-navy-50/60 active:bg-navy-50"
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-lg font-bold text-navy-950 sm:text-xl">
                <ChairTitle chair={item} />
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-navy-700">
                <span>
                  <span className="sr-only">דגם: </span>
                  {item.modelName}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  מידה <span className="ltr-nums">{item.seatSizeLabel}</span>
                </span>
                <span aria-hidden="true">·</span>
                <StatusBadge status={item.status} />
                <span aria-hidden="true">·</span>
                <span>
                  {item.location
                    ? item.location.type === 'department'
                      ? `מחלקה ${item.location.name}`
                      : item.location.name /* storage names already start with "מחסן" */
                    : 'ללא מיקום'}
                </span>
              </p>
            </div>
            <ChevronLeft aria-hidden="true" className="size-5 shrink-0 text-navy-400" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------- Page ----------

export function WheelchairListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useMemo(() => parseWheelchairQuery(searchParams), [searchParams]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedId = useId();
  const selection = useSelection();
  // Selecting chairs is for printing QR labels – a computer-only screen.
  const selectable = !useIsPhone();

  const catalogs = useCatalogs();
  const list = useWheelchairList(query);

  // Built from the LATEST address (not this render's copy): two quick changes in a row
  // (e.g. "ניקוי הכול" and then a location) must not bring back an old filter.
  const update = (patch: Partial<WheelchairQuery>, resetPage = true) => {
    setSearchParams(
      (current) => {
        const next: WheelchairQuery = { ...parseWheelchairQuery(current), ...patch };
        if (resetPage && !('page' in patch)) delete next.page;
        return toSearchParams(next);
      },
      { replace: true },
    );
  };

  const advancedCount = countAdvancedFilters(query);
  const chips = buildFilterChips(query, catalogs.data);
  // Keep the current sort when clearing filters.
  const clearAll = () => update(CLEAR_ALL_FILTERS);

  const sortValue = `${query.sortBy ?? 'assetCode'}:${query.sortDir ?? 'asc'}`;

  return (
    <>
      <PageHeader
        title="כיסאות גלגלים"
        description="חיפוש, סינון וצפייה בכל הכיסאות במלאי"
        actions={
          <GuardedLink permission="chairs.edit" to="/wheelchairs/new" className={buttonClass('primary')}>
            <Plus aria-hidden="true" className="size-5" />
            הוספת כיסא
          </GuardedLink>
        }
      />

      <section className={`${cardClass} mb-4 space-y-4 p-4`} aria-label="חיפוש וסינון">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1.5">
            <label htmlFor="wheelchair-search" className="font-medium text-navy-900">
              חיפוש
            </label>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-navy-400" />
              <input
                id="wheelchair-search"
                type="search"
                className={`${inputClass} ps-10`}
                placeholder="מספר כיסא (למשל 5), שם מטופל/ת, דגם, יצרן או מספר סידורי"
                value={query.q ?? ''}
                onChange={(e) => update({ q: e.target.value || undefined })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 sm:w-64">
            <label htmlFor="wheelchair-sort" className="font-medium text-navy-900">
              מיון
            </label>
            <select
              id="wheelchair-sort"
              className={inputClass}
              value={sortValue}
              onChange={(e) => {
                const option = sortOptions.find((o) => `${o.field}:${o.dir}` === e.target.value);
                if (option) update({ sortBy: option.field, sortDir: option.dir === 'desc' ? 'desc' : undefined });
              }}
            >
              {sortOptions.map((o) => (
                <option key={`${o.field}:${o.dir}`} value={`${o.field}:${o.dir}`}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <StatusFilter query={query} onChange={update} />

        <div>
          <button
            type="button"
            className={buttonClass('secondary')}
            aria-expanded={advancedOpen}
            aria-controls={advancedId}
            onClick={() => setAdvancedOpen((o) => !o)}
          >
            <SlidersHorizontal aria-hidden="true" className="size-5" />
            סינון מתקדם
            {advancedCount > 0 ? (
              <span className="rounded-full bg-teal-600 px-2 text-sm text-white">
                {advancedCount}
                <span className="sr-only"> סינונים פעילים</span>
              </span>
            ) : null}
          </button>
          <div id={advancedId} hidden={!advancedOpen} className="mt-4 border-t border-navy-100 pt-4">
            <WheelchairFilters query={query} catalogs={catalogs.data} onChange={update} />
          </div>
        </div>
      </section>

      {chips.length > 0 ? (
        <section aria-label="סינונים פעילים" className="mb-4 flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-teal-300 bg-teal-50 px-3 text-sm font-medium text-teal-900 hover:bg-teal-100"
              aria-label={`הסרת סינון: ${chip.label}`}
              onClick={() => update(chip.remove)}
            >
              {chip.label}
              <X aria-hidden="true" className="size-4" />
            </button>
          ))}
          <button type="button" className={buttonClass('ghost', 'min-h-9 text-sm')} onClick={clearAll}>
            ניקוי הכול
          </button>
        </section>
      ) : null}

      <section className={cardClass} aria-label="תוצאות" aria-busy={list.isFetching}>
        {list.isPending ? (
          <LoadingState label="טוען כיסאות…" />
        ) : list.isError ? (
          <ErrorState onRetry={() => void list.refetch()} />
        ) : list.data.total === 0 ? (
          <EmptyState
            title="לא נמצאו כיסאות"
            description="נסו לשנות את החיפוש או להסיר חלק מהסינונים."
            action={
              <button type="button" className={buttonClass('secondary')} onClick={clearAll}>
                ניקוי הכול
              </button>
            }
          />
        ) : (
          <div className={list.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-4 py-1">
              {selectable ? <SelectPageCheckbox items={list.data.items} selection={selection} /> : <span />}
              <p className="text-sm text-navy-600" aria-live="polite">
                {selection.selected.size > 0 ? selectedCountLabel(selection.selected.size) : list.data.total === 1 ? 'כיסא אחד' : `${list.data.total} כיסאות`}
              </p>
            </div>
            <ResultsList items={list.data.items} selection={selection} selectable={selectable} />
            <div className="border-t border-navy-100 px-4 pb-4">
              <Pagination
                page={list.data.page}
                pageSize={list.data.pageSize}
                total={list.data.total}
                onPageChange={(page) => {
                  update({ page }, false);
                  window.scrollTo({ top: 0 });
                }}
              />
            </div>
          </div>
        )}
      </section>

      {selectable ? <SelectionBar selection={selection} /> : null}
    </>
  );
}
