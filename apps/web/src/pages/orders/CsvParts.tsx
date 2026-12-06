import { decodeCsvBytes, parseCsv } from '@galgalook/shared';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useRef, useState } from 'react';
import { buttonClass } from '../../components/ui.ts';

/**
 * "ייבוא מקובץ" (Phase 5e): a CSV file (from Excel: "שמירה בשם" → CSV) is read in the browser –
 * UTF-8 or the older Hebrew Windows encoding – and handed over as rows of cells. With a link to a
 * sample file that opens in Excel. Nothing is saved here.
 */
export function CsvFileButton({
  label,
  sampleHref,
  hint,
  onRows,
  disabled = false,
}: {
  label: string;
  sampleHref: string;
  hint: string;
  onRows: (rows: string[][], fileName: string) => void;
  /** While the catalog is loading (a file is matched against it). */
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('הקובץ גדול מדי (עד 2MB).');
      const rows = parseCsv(decodeCsvBytes(new Uint8Array(await file.arrayBuffer())));
      onRows(rows, file.name);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'לא הצלחנו לקרוא את הקובץ.');
    } finally {
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div className="space-y-1.5" data-csv-import>
      <input ref={input} type="file" accept=".csv,text/csv,text/plain" hidden data-csv-input onChange={(e) => void choose(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass('secondary')} disabled={disabled} onClick={() => input.current?.click()}>
          <FileSpreadsheet aria-hidden="true" className="size-5" />
          {label}
        </button>
        <a href={sampleHref} download className="inline-flex items-center gap-1 text-sm text-teal-800 underline underline-offset-2">
          <Download aria-hidden="true" className="size-4" />
          קובץ לדוגמה
        </a>
      </div>
      <p className="text-sm text-navy-600">{hint}</p>
      {error ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The rows that were not used, by their line in the file. */
export function CsvProblems({ problems }: { problems: ReadonlyArray<{ line: number; problems: string[] }> }) {
  if (!problems.length) return null;
  return (
    <div className="space-y-1" data-import-problems>
      <p className="font-semibold">{problems.length === 1 ? 'שורה אחת לא נקלטה:' : `${problems.length} שורות לא נקלטו:`}</p>
      <ul className="list-inside list-disc text-sm">
        {problems.slice(0, 20).map((p) => (
          <li key={p.line}>
            שורה <span className="ltr-nums">{p.line}</span>: {p.problems.join('; ')}
          </li>
        ))}
        {problems.length > 20 ? <li>ועוד {problems.length - 20} שורות</li> : null}
      </ul>
    </div>
  );
}
