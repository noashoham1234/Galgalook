import type { DashboardSummary } from '@galgalook/shared';
import { Link } from 'react-router';
import { cardClass } from '../../components/ui.ts';

/**
 * "מלאי פנוי לפי דגם ומידה" (2026-12-07): rows = models, columns = sizes, each cell the number of
 * free chairs ("זמין"; 0 = a grey "–"). A number opens the chair list filtered to that model, size and
 * "זמין". Models / sizes with no free chair at all are still listed (what is missing is the point).
 */
export function FreeStockTable({ data }: { data: Pick<DashboardSummary, 'models' | 'seatSizes' | 'freeStock'> }) {
  const count = (modelId: string, seatSizeId: string) => data.freeStock.find((c) => c.modelId === modelId && c.seatSizeId === seatSizeId)?.count ?? 0;
  const modelTotal = (modelId: string) => data.freeStock.filter((c) => c.modelId === modelId).reduce((s, c) => s + c.count, 0);
  const sizeTotal = (seatSizeId: string) => data.freeStock.filter((c) => c.seatSizeId === seatSizeId).reduce((s, c) => s + c.count, 0);
  const total = data.freeStock.reduce((s, c) => s + c.count, 0);
  const cell = 'px-3 py-2 text-center tabular-nums';
  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="free-stock-title" data-free-stock>
      <h2 id="free-stock-title" className="text-lg font-bold text-navy-950">
        מלאי פנוי לפי דגם ומידה
      </h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">מספר הכיסאות הזמינים לפי דגם (שורות) ומידה (עמודות)</caption>
          <thead className="border-b border-navy-200 text-navy-700">
            <tr>
              <th scope="col" className="py-2 text-start font-semibold">
                דגם
              </th>
              {data.seatSizes.map((s) => (
                <th key={s.id} scope="col" className={`${cell} font-semibold`}>
                  <span className="ltr-nums">{s.label}</span>
                </th>
              ))}
              <th scope="col" className={`${cell} font-semibold`}>
                סה״כ
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-50">
            {data.models.map((m) => (
              <tr key={m.id}>
                <th scope="row" className="py-2 text-start text-base font-bold whitespace-nowrap text-navy-950">
                  {m.name}
                </th>
                {data.seatSizes.map((s) => {
                  const n = count(m.id, s.id);
                  return (
                    <td key={s.id} className={cell} data-free-cell={`${m.name}|${s.label}`}>
                      {n === 0 ? (
                        <span className="text-navy-300" aria-label="אין">
                          –
                        </span>
                      ) : (
                        <Link
                          to={`/wheelchairs?status=available&model=${m.id}&size=${s.id}`}
                          className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md font-bold text-teal-800 underline-offset-2 hover:bg-teal-50 hover:underline"
                          aria-label={`${n} כיסאות ${m.name} במידה ${s.label} פנויים`}
                        >
                          {n}
                        </Link>
                      )}
                    </td>
                  );
                })}
                <td className={`${cell} font-semibold text-navy-950`}>{modelTotal(m.id)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-navy-200">
            <tr>
              <th scope="row" className="py-2 text-start font-semibold text-navy-800">
                סה״כ
              </th>
              {data.seatSizes.map((s) => (
                <td key={s.id} className={`${cell} font-semibold text-navy-950`}>
                  {sizeTotal(s.id)}
                </td>
              ))}
              <td className={`${cell} font-bold text-navy-950`}>{total}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
