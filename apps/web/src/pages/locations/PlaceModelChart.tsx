import type { ModelCount } from '@galgalook/shared';
import { BarChart3, Table2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import { useCatalogs } from '../../api/hooks.ts';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { useIsPhone } from '../../lib/device.ts';
import { MODEL_COLORS } from '../dashboard/DepartmentModelChart.tsx';

const VIEW_KEY = 'galgalook.placeChart.view';
type View = 'chart' | 'table';
const INK = '#1b3354';
const INK_MUTED = '#2f4667';
/** A model past the 8 palette colors (none today) – the neutral "other" grey. */
const OTHER_COLOR = '#8a94a6';

function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'chart';
  } catch {
    return 'chart';
  }
}

interface Row {
  name: string;
  chairs: number;
  color: string;
}

function ChartTooltip({ active, payload }: TooltipContentProps<number, string>) {
  if (!active || !payload?.length) return null;
  const row = payload[0]!.payload as Row;
  return (
    <div dir="rtl" className="flex items-center gap-2 rounded-lg border border-navy-100 bg-white px-3 py-2 shadow-md">
      <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} />
      <span className="font-semibold text-navy-950">{row.name}</span>
      <span className="tabular-nums text-navy-800">{row.chairs === 1 ? 'כיסא אחד' : `${row.chairs} כיסאות`}</span>
    </div>
  );
}

/**
 * "כיסאות לפי דגם" on a place page: one bar per model with chairs. The model
 * color is the same as on the dashboard (fixed catalog order, never cycled); the
 * model name is on the axis, so identity never depends on color. "הצגה כטבלה"
 * replaces the chart (remembered on the device); phones show only the table.
 */
export function PlaceModelChart({ byModel, description }: { byModel: ModelCount[]; description: string }) {
  const catalogs = useCatalogs();
  const phone = useIsPhone();
  const [view, setView] = useState<View>(readView);
  const tableId = useId();
  const showTable = phone || view === 'table';
  const order = catalogs.data?.models.map((m) => m.id) ?? [];
  const colorOf = (modelId: string) => MODEL_COLORS[order.indexOf(modelId)] ?? OTHER_COLOR;
  const rows: Row[] = byModel.map((m) => ({ name: m.modelName, chairs: m.chairs, color: colorOf(m.modelId) }));
  const total = rows.reduce((sum, r) => sum + r.chairs, 0);
  // Long model names: tilted when there are more than 3 bars, so they never run into each other.
  const tilt = rows.length > 3;

  const toggle = () => {
    const next: View = view === 'table' ? 'chart' : 'table';
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* private mode: the choice is just not remembered */
    }
  };

  const table = (
    <div id={tableId} className={showTable ? 'mt-3 overflow-x-auto' : 'sr-only'}>
      <table className="w-full text-start">
        <caption className="sr-only">כיסאות לפי דגם</caption>
        <thead>
          <tr className="border-b border-navy-100 text-sm text-navy-600">
            <th scope="col" className="py-2 text-start font-medium">
              דגם
            </th>
            <th scope="col" className="py-2 text-end font-medium">
              כיסאות
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-navy-50">
              <th scope="row" className="py-2 text-start font-semibold text-navy-900">
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="size-3 rounded-sm" style={{ backgroundColor: r.color }} />
                  {r.name}
                </span>
              </th>
              <td className="py-2 text-end font-semibold tabular-nums text-navy-950">{r.chairs}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="py-2 text-start font-bold text-navy-950">
              סה״כ
            </th>
            <td className="py-2 text-end font-bold tabular-nums text-navy-950">{total}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby={`${tableId}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={`${tableId}-title`} className="text-lg font-bold text-navy-950">
            כיסאות לפי דגם
          </h2>
          <p className="mt-1 text-sm text-navy-600">{description}</p>
        </div>
        {phone || rows.length === 0 ? null : (
          <button type="button" className={buttonClass('ghost', 'min-h-9 text-sm')} aria-controls={tableId} onClick={toggle}>
            {showTable ? <BarChart3 aria-hidden="true" className="size-4" /> : <Table2 aria-hidden="true" className="size-4" />}
            {showTable ? 'הצגה כגרף' : 'הצגה כטבלה'}
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 text-navy-600">אין כאן כיסאות כרגע.</p>
      ) : (
        <>
          {showTable ? null : (
            <div className={tilt ? "mt-3 h-80" : "mt-3 h-72"} aria-hidden="true" data-testid="place-model-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} margin={{ top: 8, right: 8, left: 8, bottom: 8 }} barCategoryGap="28%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e1e8f1" vertical={false} />
                  <XAxis dataKey="name" reversed interval={0} tick={{ fontSize: 15, fontWeight: 700, fill: INK }} tickLine={false} angle={tilt ? -30 : 0} textAnchor={tilt ? 'end' : 'middle'} height={tilt ? 90 : 36} />
                  <YAxis orientation="right" allowDecimals={false} tick={{ fontSize: 14, fill: INK_MUTED }} width={36} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#f2f5f9' }} content={(props) => <ChartTooltip {...(props as TooltipContentProps<number, string>)} />} wrapperStyle={{ outline: 'none' }} />
                  <Bar dataKey="chairs" name="כיסאות" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {rows.map((r) => (
                      <Cell key={r.name} fill={r.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {table}
        </>
      )}
    </section>
  );
}
