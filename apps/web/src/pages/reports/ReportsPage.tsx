import {
  REPORT_DESCRIPTIONS,
  REPORT_KINDS,
  REPORT_LABELS,
  REPORT_MIN_YEAR,
  REPORT_PERIOD_LABELS,
  REPORT_PERIODS,
  type ReportKind,
  type ReportPeriod,
} from '@galgalook/shared';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { fileOutput } from '../../adapters/files.ts';
import { ApiError } from '../../api/http.ts';
import { useCatalogs } from '../../api/hooks.ts';
import { useInstitutionSettings } from '../../api/institution.ts';
import { downloadReportExcel, recordReportPrinted, useReport, type ReportChoice } from '../../api/reports.ts';
import { Field } from '../../components/Field.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { ReportDocument } from './ReportDocument.tsx';
import { ReportPrint } from './ReportPrint.tsx';

/** The quarter we are in (Israel time is close enough for a default). */
function currentQuarter(now = new Date()): ReportPeriod {
  return (['q1', 'q2', 'q3', 'q4'] as const)[Math.floor(now.getMonth() / 3)]!;
}

/** The choice lives in the address, so a report can be opened again (and the back button works). */
function useReportChoice(): [ReportChoice, (patch: Partial<ReportChoice>) => void] {
  const [params, setParams] = useSearchParams();
  const thisYear = new Date().getFullYear();
  const kind = (REPORT_KINDS as readonly string[]).includes(params.get('kind') ?? '') ? (params.get('kind') as ReportKind) : 'inventory';
  const period = (REPORT_PERIODS as readonly string[]).includes(params.get('period') ?? '') ? (params.get('period') as ReportPeriod) : currentQuarter();
  const yearParam = Number(params.get('year'));
  const year = Number.isInteger(yearParam) && yearParam >= REPORT_MIN_YEAR && yearParam <= thisYear ? yearParam : thisYear;
  const departmentId = params.get('department') || null;
  const choice: ReportChoice = { kind, period, year, departmentId };
  const update = (patch: Partial<ReportChoice>) => {
    const next = { ...choice, ...patch };
    setParams(
      (current) => {
        const p = new URLSearchParams(current);
        p.set('kind', next.kind);
        p.set('year', String(next.year));
        p.set('period', next.period);
        if (next.departmentId) p.set('department', next.departmentId);
        else p.delete('department');
        return p;
      },
      { replace: true },
    );
  };
  return [choice, update];
}

/**
 * "דוחות" (Phase 6a, computers only, all three roles): choose the report, the year, the period
 * (quarter / half / year of the calendar year) and optionally a department. The report is built
 * on the server; nothing here identifies a patient.
 */
export function ReportsPage() {
  const [choice, update] = useReportChoice();
  const catalogs = useCatalogs();
  const institution = useInstitutionSettings();
  const report = useReport(choice);
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - REPORT_MIN_YEAR + 1 }, (_, i) => thisYear - i);
  const departments = (catalogs.data?.departments ?? []).filter((d) => d.active !== false);
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);
  const ready = report.data && !report.isPlaceholderData ? report.data : null;
  const institutionHeader = { name: institution.data?.name ?? null, logo: institution.data?.logo ?? null };

  const downloadExcel = async () => {
    setDownloading(true);
    try {
      const file = await downloadReportExcel(choice);
      fileOutput.saveFile(file.fileName, file.data);
      toast.show('קובץ האקסל ירד למחשב', 'success');
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'ההורדה נכשלה. נסו שוב.', 'error');
    } finally {
      setDownloading(false);
    }
  };
  const print = () => {
    // Recorded in the audit log; the print window opens at once (browsers block a late one).
    void recordReportPrinted(choice).catch(() => undefined);
    fileOutput.printPage();
  };

  return (
    <>
      <PageHeader title="דוחות" />
      <section className={`${cardClass} mb-6 space-y-5 p-4 sm:p-6`} aria-label="בחירת דוח" data-report-choice>
        <fieldset>
          <legend className="mb-2 font-medium text-navy-900">איזה דוח?</legend>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {REPORT_KINDS.map((kind) => {
              const checked = choice.kind === kind;
              return (
                <label
                  key={kind}
                  htmlFor={`report-kind-${kind}`}
                  className={`grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 rounded-lg border-2 p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-600 ${
                    checked ? 'border-teal-600 bg-teal-50' : 'border-navy-100 hover:border-navy-300'
                  }`}
                >
                  <input id={`report-kind-${kind}`} type="radio" name="report-kind" value={kind} checked={checked} onChange={() => update({ kind })} className="row-span-2 mt-1.5 size-4 accent-teal-700" />
                  <span className="font-semibold text-navy-950">{REPORT_LABELS[kind]}</span>
                  <span className="text-sm text-navy-700">{REPORT_DESCRIPTIONS[kind]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="שנה">
            {(props) => (
              <select {...props} className={inputClass} value={choice.year} onChange={(e) => update({ year: Number(e.target.value) })}>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="תקופה">
            {(props) => (
              <select {...props} className={inputClass} value={choice.period} onChange={(e) => update({ period: e.target.value as ReportPeriod })}>
                {REPORT_PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {REPORT_PERIOD_LABELS[p]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="מחלקה">
            {(props) => (
              <select {...props} className={inputClass} value={choice.departmentId ?? ''} onChange={(e) => update({ departmentId: e.target.value || null })}>
                <option value="">כל המחלקות</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </section>

      <div className="mb-3 flex flex-wrap justify-end gap-2" data-report-actions>
        <button type="button" className={buttonClass('secondary')} disabled={!ready || downloading} onClick={() => void downloadExcel()}>
          <FileSpreadsheet aria-hidden="true" className="size-5" />
          {downloading ? 'מכינים את הקובץ…' : 'הורדה לאקסל'}
        </button>
        <button type="button" className={buttonClass('primary')} disabled={!ready} onClick={print}>
          <Printer aria-hidden="true" className="size-5" />
          הדפסה / שמירה כ-PDF
        </button>
      </div>
      <section className={`${cardClass} p-4 sm:p-6`} aria-live="polite" aria-busy={report.isFetching}>
        {report.isPending ? (
          <LoadingState label="מכינים את הדוח…" />
        ) : report.isError ? (
          <ErrorState onRetry={() => void report.refetch()} />
        ) : (
          <div className={report.isPlaceholderData ? 'opacity-60' : undefined}>
            <ReportDocument view={report.data} institution={institutionHeader} />
          </div>
        )}
      </section>
      {ready ? <ReportPrint view={ready} institution={institutionHeader} /> : null}
    </>
  );
}

