import { chairQrLink } from '@galgalook/shared';
import { ChevronLeft, ChevronRight, Download, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { fileOutput } from '../../adapters/files.ts';
import { useQrLabelChairs } from '../../api/hooks.ts';
import { useQrLinkBase } from '../../api/settings.ts';
import { Field } from '../../components/Field.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { loadLabelFonts } from '../../labels/fonts.ts';
import { PagePreview } from '../../labels/PagePreview.tsx';
import { labelsPerPage, layoutQrLabels, QR_LABEL_TEMPLATES, qrTemplateById } from '../../labels/qrLabels.ts';
import type { LabelPage } from '../../labels/types.ts';

const QR_PDF_FILE_NAME = 'galgalook-qr-labels.pdf';
const SHOWN_CODES = 24;

/** Builds the PDF in the background whenever the pages change. */
function usePdf(pages: LabelPage[] | null, title: string) {
  const [state, setState] = useState<{ pages: LabelPage[] | null; blob: Blob | null; failed: boolean }>({ pages: null, blob: null, failed: false });
  useEffect(() => {
    if (!pages?.length) return;
    let cancelled = false;
    Promise.all([import('../../labels/pdf.ts'), loadLabelFonts()])
      .then(([{ renderLabelPdf }, fonts]) => renderLabelPdf(pages, fonts, title))
      .then((bytes) => {
        if (!cancelled) setState({ pages, blob: new Blob([bytes], { type: 'application/pdf' }), failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ pages, blob: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [pages, title]);
  // A result for older pages is not shown as ready.
  return state.pages === pages ? state : { blob: null, failed: false };
}

/** QR labels for the chairs in the address (?chairs=id,id…). */
export function QrLabelsSection({
  ids,
  templateId,
  startAt,
  onChange,
}: {
  ids: string[];
  templateId: string;
  startAt: number;
  onChange: (next: { template?: string; start?: number }) => void;
}) {
  const chairs = useQrLabelChairs(ids);
  const base = useQrLinkBase();
  const toast = useToast();
  const template = qrTemplateById(templateId);
  const perPage = labelsPerPage(template);
  const start = Math.min(Math.max(1, startAt), perPage);
  const [pageIndex, setPageIndex] = useState(0);

  const pages = useMemo(
    () => (chairs.data ? layoutQrLabels(chairs.data.map((c) => ({ assetCode: c.assetCode, link: chairQrLink(base, c.qrToken) })), template, start) : null),
    [chairs.data, base, template, start],
  );
  const pdf = usePdf(pages, 'GalgaLook QR labels');

  if (ids.length === 0) {
    return (
      <section className={cardClass}>
        <EmptyState
          title="לא נבחרו כיסאות להדפסה"
          description='ברשימת הכיסאות מסמנים כיסאות ולוחצים "הדפסת מדבקות QR", או בדף של כיסא לוחצים "הדפסת מדבקה".'
          action={
            <Link to="/wheelchairs" className={buttonClass('primary')}>
              מעבר לרשימת הכיסאות
            </Link>
          }
        />
      </section>
    );
  }
  if (chairs.isPending) return <LoadingState label="טוען את הכיסאות שנבחרו…" />;
  if (chairs.isError) return <ErrorState onRetry={() => void chairs.refetch()} />;

  const found = chairs.data;
  if (found.length === 0) {
    return (
      <section className={cardClass}>
        <EmptyState title="הכיסאות שנבחרו לא נמצאו" description="ייתכן שהקישור ישן. בחרו את הכיסאות מחדש ברשימה." />
      </section>
    );
  }
  const totalPages = pages?.length ?? 0;
  const shownPage = Math.min(pageIndex, Math.max(0, totalPages - 1));

  const open = () => {
    if (!pdf.blob) return;
    if (!fileOutput.openPdf(pdf.blob)) {
      fileOutput.saveFile(QR_PDF_FILE_NAME, pdf.blob);
      toast.show('הדפדפן לא אפשר לפתוח חלון חדש, ולכן הקובץ ירד למכשיר. פתחו אותו והדפיסו משם.', 'info');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="space-y-6">
        <section className={`${cardClass} space-y-4 p-4 sm:p-6`} aria-labelledby="qr-labels-title">
          <h2 id="qr-labels-title" className="text-lg font-bold text-navy-950">
            מדבקות QR לכיסאות
          </h2>
          <p className="text-navy-800">
            <strong className="ltr-nums">{found.length}</strong> {found.length === 1 ? 'מדבקה' : 'מדבקות'} ·{' '}
            <strong className="ltr-nums">{totalPages}</strong> {totalPages === 1 ? 'עמוד' : 'עמודים'}
          </p>
          <ul className="flex flex-wrap gap-1.5" aria-label="הכיסאות שיודפסו">
            {found.slice(0, SHOWN_CODES).map((c) => (
              <li key={c.id} className="ltr-nums rounded-full bg-navy-50 px-2.5 py-0.5 text-sm ring-1 ring-navy-100">
                {c.assetCode}
              </li>
            ))}
            {found.length > SHOWN_CODES ? <li className="px-1 text-sm text-navy-600">ועוד {found.length - SHOWN_CODES}</li> : null}
          </ul>
          {found.length < new Set(ids).size ? (
            <p role="note" className="rounded-lg bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
              {new Set(ids).size - found.length} מהכיסאות שנבחרו לא נמצאו ולא יודפסו.
            </p>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="תבנית הדפסה" hint={template.description}>
              {(props) => (
                <select {...props} className={inputClass} value={template.id} onChange={(e) => onChange({ template: e.target.value, start: 1 })}>
                  {QR_LABEL_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="להתחיל ממדבקה מספר" hint="לגיליון מדבקות שחלקו כבר נוצל. הספירה מימין לשמאל, מלמעלה למטה.">
              {(props) => (
                <select {...props} className={inputClass} value={start} onChange={(e) => onChange({ start: Number(e.target.value) })}>
                  {Array.from({ length: perPage }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={buttonClass('primary')} disabled={!pdf.blob} onClick={open}>
              <Printer aria-hidden="true" className="size-5" />
              פתיחה להדפסה
            </button>
            <button
              type="button"
              className={buttonClass('secondary')}
              disabled={!pdf.blob}
              onClick={() => pdf.blob && fileOutput.saveFile(QR_PDF_FILE_NAME, pdf.blob)}
            >
              <Download aria-hidden="true" className="size-5" />
              הורדת PDF
            </button>
            <span role="status" aria-live="polite" className="text-sm text-navy-600">
              {pdf.failed ? 'יצירת הקובץ נכשלה. רעננו את הדף ונסו שוב.' : pdf.blob ? 'הקובץ מוכן.' : 'מכינים את הקובץ…'}
            </span>
          </div>
        </section>

        <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="qr-labels-tips">
          <h2 id="qr-labels-tips" className="mb-3 text-lg font-bold text-navy-950">
            איך מדפיסים ומדביקים
          </h2>
          <ul className="list-disc space-y-2 ps-5 text-navy-800">
            <li>
              מדפיסים ב<strong>גודל אמיתי (100%)</strong>. בחלון ההדפסה מבטלים "התאמה לדף" / "Fit to page", כדי שהמדבקות לא יתכווצו.
            </li>
            <li>גוזרים לאורך הקווים המקווקווים. המרחק מהקו לקוד הוא שוליים בטוחים, כך ששום דבר חשוב לא ייחתך.</li>
            <li>
              מדביקים או מחברים את המדבקה על <strong>חלק קבוע של שלדת הכיסא</strong> (למשל המוט שמאחורי המשענת או מתחת למושב), לא על ריפוד,
              משענת או חלק שאפשר להוריד – ובמקום שקל לכוון אליו את הטלפון.
            </li>
            <li>בשלט מנוילן: מנילנים אחרי הגזירה ומחברים לשלדה באזיקון.</li>
            <li>מדבקה שנפגעה או אבדה: מדפיסים שוב מדף הכיסא (אותו קוד). אם יש חשש שמישהו לא מורשה צילם אותה, מנהל/ת פיזיותרפיה יכול/ה להחליף את הקוד.</li>
          </ul>
        </section>
      </div>

      <section aria-label="תצוגה מקדימה" className="space-y-3">
        {pages && pages[shownPage] ? <PagePreview page={pages[shownPage]} /> : null}
        {totalPages > 1 ? (
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              className={buttonClass('ghost')}
              disabled={shownPage === 0}
              onClick={() => setPageIndex(shownPage - 1)}
              aria-label="העמוד הקודם"
            >
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
            <span className="text-navy-800">
              עמוד <span className="ltr-nums">{shownPage + 1}</span> מתוך <span className="ltr-nums">{totalPages}</span>
            </span>
            <button
              type="button"
              className={buttonClass('ghost')}
              disabled={shownPage >= totalPages - 1}
              onClick={() => setPageIndex(shownPage + 1)}
              aria-label="העמוד הבא"
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
