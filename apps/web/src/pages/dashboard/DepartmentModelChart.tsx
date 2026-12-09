import { BarChart3, Table2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import type { LocationCount } from '../../api/types.ts';
import { PlaceDot } from '../../components/PlaceColor.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';

const AXIS_FONT = "700 16px 'Heebo Variable', Heebo, Arial, sans-serif";
let measureCanvas: HTMLCanvasElement | null = null;
/** Width of a department name on the axis (16px bold); an estimate where canvas is missing (tests). */
function textWidth(text: string): number {
  measureCanvas ??= document.createElement('canvas');
  const ctx = typeof measureCanvas.getContext === 'function' ? measureCanvas.getContext('2d') : null;
  if (!ctx) return text.length * 10;
  ctx.font = AXIS_FONT;
  return ctx.measureText(text).width;
}

/** The last choice (chart or table) is remembered on this device. */
const VIEW_KEY = 'galgalook.departmentChart.view';
type View = 'chart' | 'table';
function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'chart';
  } catch {
    return 'chart';
  }
}
function saveView(view: View) {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage may be blocked (private mode) – the choice is then just not remembered.
  }
}

/**
 * Categorical colors for chair models, in FIXED catalog order (a model keeps its
 * color; colors are never cycled). The first eight slots of the validated
 * reference palette (dataviz skill): adjacent pairs pass the colour-blind and
 * normal-vision separation checks on white. Three slots are below 3:1 contrast,
 * so the chart always has a legend, a tooltip and a visible table view.
 * A 9th+ model folds into "אחר".
 */
export const MODEL_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'] as const;
const OTHER_COLOR = '#8c8a83';
const OTHER_ID = '__other__';
const INK = '#1b3354';
const INK_MUTED = '#2f4667';

interface Series {
  id: string;
  name: string;
  color: string;
}

/** One series per model (catalog order); models past the palette fold into "אחר". Models with no chairs are left out. */
function buildSeries(models: Array<{ id: string; name: string }>, data: LocationCount[]): { series: Series[]; rows: Array<Record<string, number | string>> } {
  const used = (id: string) => data.some((d) => (d.byModel[id] ?? 0) > 0);
  const named = models.slice(0, MODEL_COLORS.length);
  const folded = models.slice(MODEL_COLORS.length).map((m) => m.id);
  const series: Series[] = named
    .map((m, i) => ({ id: m.id, name: m.name, color: MODEL_COLORS[i]! }))
    .filter((s) => used(s.id));
  if (folded.some(used)) series.push({ id: OTHER_ID, name: 'אחר', color: OTHER_COLOR });
  const rows = data.map((d) => {
    const patients = d.patients ?? 0;
    // `labelAt`: where "כיסאות/מטופלים" sits – above the column or the dashed line, whichever is higher.
    const row: Record<string, number | string> = { name: d.name, color: d.color, total: d.chairs, patients, labelAt: Math.max(d.chairs, patients) };
    for (const s of series) {
      row[s.id] = s.id === OTHER_ID ? folded.reduce((sum, id) => sum + (d.byModel[id] ?? 0), 0) : (d.byModel[s.id] ?? 0);
    }
    return row;
  });
  return { series, rows };
}

function ChartTooltip({ active, payload, label, series }: TooltipContentProps<number, string> & { series: Series[] }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]!.payload as Record<string, number>;
  const lines = series.filter((s) => (row[s.id] ?? 0) > 0);
  return (
    <div dir="rtl" className="rounded-lg border border-navy-100 bg-white px-3 py-2 text-start shadow-md">
      <p className="font-semibold text-navy-950">
        {label} · {row.total} כיסאות · {row.patients} מטופלים
      </p>
      {lines.length === 0 ? <p className="text-sm text-navy-600">אין כיסאות משויכים</p> : null}
      <ul className="mt-1 space-y-0.5">
        {lines.map((s) => (
          <li key={s.id} className="flex items-center gap-2 text-sm text-navy-800">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
            <span className="flex-1">{s.name}</span>
            <span className="font-semibold tabular-nums">{row[s.id]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const PATIENTS_INK = '#1b3354';
const BAR_GAP = 0.22;
const Y_AXIS_WIDTH = 36;

/**
 * The patients of a department (2026-12-07): a dashed line across the column at the number of
 * patients "במוסד" (same scale as the chairs – one axis), and "כיסאות/מטופלים" above it all.
 */
function PatientsMark({ cx, cy, width }: { cx?: number; cy?: number; width: number }) {
  if (cx === undefined || cy === undefined) return null;
  return <line x1={cx - width / 2} x2={cx + width / 2} y1={cy} y2={cy} stroke={PATIENTS_INK} strokeWidth={2} strokeDasharray="6 4" />;
}
function RatioLabel({ cx, cy, payload }: { cx?: number; cy?: number; payload?: Record<string, number> }) {
  if (cx === undefined || cy === undefined || !payload) return null;
  return (
    <text x={cx} y={cy - 8} textAnchor="middle" fontSize={14} fontWeight={600} fill={INK} direction="ltr">
      {`${payload.total}/${payload.patients}`}
    </text>
  );
}

/** "כיסאות לפי מחלקה": one stacked bar per department, split by model; the patients as a dashed line. */
export function DepartmentModelChart({ data, models }: { data: LocationCount[]; models: Array<{ id: string; name: string }> }) {
  const [view, setView] = useState<View>(readView);
  const showTable = view === 'table';
  const [chartWidth, setChartWidth] = useState(0);
  const toggle = () => {
    const next: View = showTable ? 'chart' : 'table';
    setView(next);
    saveView(next);
  };
  const tableId = useId();
  const { series, rows } = buildSeries(models, data);
  // Straight names when each column is wider than the widest name (measured in the real font).
  const widestName = useMemo(() => Math.max(0, ...data.map((d) => textWidth(d.name))), [data]);
  const straightLabels = chartWidth > 0 && (chartWidth - 60) / Math.max(1, rows.length) >= widestName + 6;
  // The width of one column (for the dashed patients line across it).
  const barWidth = chartWidth > 0 ? ((chartWidth - Y_AXIS_WIDTH - 16) / Math.max(1, rows.length)) * (1 - BAR_GAP) : 24;

  // Chart view: the table stays for screen readers (sr-only wrapper – a hidden wide
  // table would otherwise push the phone page sideways). Table view: the table
  // replaces the chart and scrolls sideways on narrow screens instead of the page.
  const table = (
    <div id={tableId} className={showTable ? 'mt-4 overflow-x-auto' : 'sr-only'}>
    <table className="w-full text-start text-sm">
      <caption className={showTable ? 'sr-only' : undefined}>כיסאות לפי מחלקה ולפי דגם</caption>
      <thead className="border-b border-navy-100 text-navy-700">
        <tr>
          <th scope="col" className="py-2 text-start font-semibold">
            מחלקה
          </th>
          {series.map((s) => (
            <th key={s.id} scope="col" className="px-2 py-2 text-start font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} data-model-color={s.color} />
                {s.name}
              </span>
            </th>
          ))}
          <th scope="col" className="py-2 text-start font-semibold">
            סה״כ
          </th>
          <th scope="col" className="px-2 py-2 text-start font-semibold">
            מטופלים
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-navy-50">
        {rows.map((r) => (
          <tr key={String(r.name)}>
            <th scope="row" className="py-2 text-start text-base font-bold whitespace-nowrap text-navy-950">
              <span className="inline-flex items-center gap-2">
                <PlaceDot color={String(r.color)} />
                {r.name}
              </span>
            </th>
            {series.map((s) => (
              <td key={s.id} className="px-2 py-1.5 tabular-nums">
                {r[s.id]}
              </td>
            ))}
            <td className="py-1.5 font-semibold tabular-nums">{r.total}</td>
            <td className="px-2 py-1.5 tabular-nums" data-patients-cell>
              {r.patients}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );

  return (
    <section className={`${cardClass} min-w-0 p-4 sm:p-6`} aria-labelledby="dept-chart-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="dept-chart-title" className="text-lg font-bold text-navy-950">
            כיסאות לפי מחלקה
          </h2>
          <p className="mt-1 text-sm text-navy-600">
            הכיסאות המשויכים למטופלי כל מחלקה (גם בתיקון), לפי דגם; הקו המקווקו – מספר המטופלים במוסד. מעל כל עמודה: כיסאות/מטופלים.
          </p>
        </div>
        <button
          type="button"
          className={buttonClass('ghost', 'min-h-9 text-sm')}
          aria-controls={tableId}
          onClick={toggle}
        >
          {showTable ? <BarChart3 aria-hidden="true" className="size-4" /> : <Table2 aria-hidden="true" className="size-4" />}
          {showTable ? 'הצגה כגרף' : 'הצגה כטבלה'}
        </button>
      </div>

      {showTable ? null : (
        <>
      {/* Legend: color + name, so identity never depends on color alone. */}
      <ul aria-label="מקרא דגמים" className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {series.map((s) => (
          <li key={s.id} className="flex items-center gap-1.5 text-sm text-navy-800">
            <span aria-hidden="true" className="size-3 rounded-sm" style={{ backgroundColor: s.color }} />
            {s.name}
          </li>
        ))}
        <li className="flex items-center gap-1.5 text-sm text-navy-800">
          <svg aria-hidden="true" width="18" height="4" className="shrink-0">
            <line x1="0" x2="18" y1="2" y2="2" stroke={PATIENTS_INK} strokeWidth="2" strokeDasharray="5 3" />
          </svg>
          מטופלים במוסד
        </li>
      </ul>

      <div className="mt-3 h-80" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" onResize={(width) => setChartWidth(width)}>
          {/* The chart is hidden from screen readers (the table says the same) – so it must not take the keyboard focus either (6c). */}
          <ComposedChart accessibilityLayer={false} tabIndex={-1} data={rows} margin={{ top: 24, right: 8, left: 8, bottom: 8 }} barCategoryGap={`${BAR_GAP * 100}%`}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e1e8f1" vertical={false} />
            <XAxis
              dataKey="name"
              reversed
              // Bold and larger, like the table; straight when every column has room for its name.
              tick={{ fontSize: 16, fontWeight: 700, fill: INK }}
              angle={straightLabels ? 0 : -35}
              textAnchor={straightLabels ? 'middle' : 'end'}
              height={straightLabels ? 36 : 70}
              interval={0}
              tickLine={false}
            />
            <YAxis
              orientation="right"
              allowDecimals={false}
              // Room above the highest column for its "כיסאות/מטופלים".
              domain={[0, (max: number) => Math.ceil(max * 1.12) + 1]}
              tick={{ fontSize: 14, fill: INK_MUTED }}
              width={Y_AXIS_WIDTH}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: '#f2f5f9' }}
              content={(props) => <ChartTooltip {...(props as TooltipContentProps<number, string>)} series={series} />}
              wrapperStyle={{ outline: 'none' }}
            />
            {series.map((s, i) => (
              <Bar
                key={s.id}
                dataKey={s.id}
                name={s.name}
                stackId="chairs"
                fill={s.color}
                // 2px surface gap between stacked segments; rounded top only on the last segment.
                stroke="#ffffff"
                strokeWidth={2}
                radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
            <Scatter dataKey="patients" name="מטופלים במוסד" isAnimationActive={false} shape={(p: { cx?: number; cy?: number }) => <PatientsMark cx={p.cx} cy={p.cy} width={barWidth} />} />
            <Scatter dataKey="labelAt" legendType="none" isAnimationActive={false} shape={(p: { cx?: number; cy?: number; payload?: Record<string, number> }) => <RatioLabel {...p} />} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
        </>
      )}
      {table}
      <p className="sr-only" style={{ color: INK }}>
        הטבלה מציגה את אותם נתונים.
      </p>
    </section>
  );
}
