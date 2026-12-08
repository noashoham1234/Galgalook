import {
  assetCodeRanges,
  CSV_SAMPLES,
  DUPLICATE_SERIAL_CODE,
  formatSeatSize,
  readChairsCsv,
  REPEAT_FILE_CODE,
  type ChairImportResult,
  type CsvProblem,
  type ImportChairRow,
  requestsReceivedText,
} from '@galgalook/shared';
import { Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useImportChairs } from '../../api/additions.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { buttonClass } from '../../components/ui.ts';
import { formatDate } from '../../lib/format.ts';
import { CsvFileButton, CsvProblems } from './CsvParts.tsx';

interface Confirm {
  kind: 'repeat' | 'serial';
  message: string;
}

/**
 * "ייבוא כיסאות מקובץ" (Phase 5e): a CSV (from Excel) with דגם, מידה, מחסן (+ יצרן, מספר סידורי,
 * תאריך רכישה, הערות). A preview first – the rows ready and the rows with a problem (not imported);
 * then the duplicate checks (the same file again, serial numbers that exist / repeat) ask for a
 * confirmation; at the end the codes and "הדפסת ברקודים".
 */
export function ChairImportDialog({ onClose }: { onClose: () => void }) {
  const catalogs = useCatalogs();
  const importChairs = useImportChairs();
  const navigate = useNavigate();
  // The rows as read; matched to the catalog only once it is loaded (a file chosen at once must not be read against an empty catalog).
  const [raw, setRaw] = useState<{ name: string; rows: string[][] } | null>(null);
  const [allowed, setAllowed] = useState({ repeat: false, serial: false });
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ChairImportResult | null>(null);

  const models = new Map((catalogs.data?.models ?? []).map((m) => [m.id, m.name]));
  const sizes = new Map((catalogs.data?.seatSizes ?? []).map((s) => [s.id, formatSeatSize(s)]));
  const rooms = new Map((catalogs.data?.locations ?? []).map((l) => [l.id, l.name]));

  const file = useMemo<{ name: string; chairs: ImportChairRow[]; problems: CsvProblem[]; error: string | null } | null>(
    () => (raw && catalogs.data ? { name: raw.name, ...readChairsCsv(raw.rows, catalogs.data) } : null),
    [raw, catalogs.data],
  );

  const read = (rows: string[][], name: string) => {
    setRaw({ name, rows });
    setAllowed({ repeat: false, serial: false });
    setConfirm(null);
    setError(null);
  };

  const submit = async (allow = allowed) => {
    if (!file?.chairs.length) return;
    setError(null);
    try {
      setDone(
        await importChairs.mutateAsync({ fileName: file.name, rows: file.chairs, allowRepeatFile: allow.repeat, allowDuplicateSerials: allow.serial }),
      );
      setConfirm(null);
    } catch (e) {
      if (e instanceof ApiError && (e.code === REPEAT_FILE_CODE || e.code === DUPLICATE_SERIAL_CODE)) {
        setConfirm({ kind: e.code === REPEAT_FILE_CODE ? 'repeat' : 'serial', message: e.message });
        return;
      }
      setConfirm(null);
      setError(e instanceof ApiError ? e.message : 'הייבוא נכשל. נסו שוב.');
    }
  };

  if (done) {
    return (
      <Modal open onClose={onClose} title={`יובאו ${done.chairs.length === 1 ? 'כיסא אחד' : `${done.chairs.length} כיסאות`}`} size="lg">
        <ModalBody className="space-y-3 pt-2">
          <div data-import-done className="space-y-2">
            <p className="text-navy-800">ייבוא {done.importNumber} · הכיסאות זמינים במחסנים שבקובץ.</p>
            <p className="ltr-nums font-semibold text-navy-950" dir="ltr" data-import-codes>
              {assetCodeRanges(done.chairs.map((c) => c.assetNumber))}
            </p>
            {requestsReceivedText(done.requestsReceived) ? (
              <p className="font-semibold text-teal-900" data-requests-received>
                {requestsReceivedText(done.requestsReceived)} – המבקשים קיבלו הודעה בפעמון.
              </p>
            ) : null}
            <p className="text-navy-700">כדאי להדביק על כל כיסא את הברקוד שלו.</p>
          </div>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            סגירה
          </button>
          <button type="button" className={buttonClass('primary')} data-autofocus onClick={() => navigate(`/labels?chairs=${done.chairs.map((c) => c.id).join(',')}`)}>
            <Printer aria-hidden="true" className="size-5" />
            הדפסת ברקודים
          </button>
        </ModalFooter>
      </Modal>
    );
  }

  const count = file?.chairs.length ?? 0;
  return (
    <Modal open onClose={onClose} title="ייבוא כיסאות מקובץ" size="lg">
      <ModalBody className="space-y-4 pt-2">
        <CsvFileButton
          label={file ? 'בחירת קובץ אחר' : 'בחירת קובץ'}
          sampleHref={CSV_SAMPLES.chairs}
          hint="קובץ CSV (אפשר לשמור מאקסל) עם העמודות: דגם, מידה, מחסן, ואם יש – יצרן, מספר סידורי, תאריך רכישה, הערות. כל שורה היא כיסא אחד."
          onRows={read}
          disabled={!catalogs.data}
        />
        {file?.error ? (
          <p role="alert" className="font-medium text-red-700">
            {file.error}
          </p>
        ) : null}
        {file && !file.error ? (
          <>
            <p className="font-semibold text-navy-950" data-import-ready>
              {file.name}: {count === 0 ? 'אין שורות תקינות לייבוא' : count === 1 ? 'כיסא אחד מוכן לייבוא' : `${count} כיסאות מוכנים לייבוא`}
            </p>
            {file.problems.length ? (
              <div className="rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300 ring-inset">
                <CsvProblems problems={file.problems} />
                <p className="mt-1 text-sm">אפשר לתקן בקובץ ולבחור אותו שוב, או לייבא בלעדיהן.</p>
              </div>
            ) : null}
            {count ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-navy-900" data-import-preview>
                  <thead>
                    <tr className="border-b border-navy-100 text-navy-600">
                      <th scope="col" className="px-2 py-1 text-start">שורה</th>
                      <th scope="col" className="px-2 py-1 text-start">דגם · מידה</th>
                      <th scope="col" className="px-2 py-1 text-start">מחסן</th>
                      <th scope="col" className="px-2 py-1 text-start">מספר סידורי</th>
                      <th scope="col" className="px-2 py-1 text-start">תאריך רכישה</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-100">
                    {file.chairs.slice(0, 50).map((c) => (
                      <tr key={c.line}>
                        <td className="ltr-nums px-2 py-1">{c.line}</td>
                        <td className="px-2 py-1 whitespace-nowrap">
                          {models.get(c.modelId)} · <span className="ltr-nums">{sizes.get(c.seatSizeId)}</span>
                        </td>
                        <td className="px-2 py-1">{rooms.get(c.storageLocationId)}</td>
                        <td className="ltr-nums px-2 py-1">{c.serialNumber ?? '—'}</td>
                        <td className="ltr-nums px-2 py-1">{c.acquisitionDate ? formatDate(c.acquisitionDate) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {count > 50 ? <p className="mt-1 text-sm text-navy-600">ועוד {count - 50} שורות.</p> : null}
              </div>
            ) : null}
          </>
        ) : null}
        {confirm ? (
          <div role="alert" data-import-confirm={confirm.kind} className="space-y-3 rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300 ring-inset">
            <p>{confirm.message}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={buttonClass('primary')}
                disabled={importChairs.isPending}
                onClick={() => {
                  const next = { ...allowed, [confirm.kind]: true };
                  setAllowed(next);
                  void submit(next);
                }}
              >
                לייבא בכל זאת
              </button>
              <button type="button" className={buttonClass('secondary')} onClick={() => setConfirm(null)}>
                חזרה
              </button>
            </div>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="font-medium text-red-700">
            {error}
          </p>
        ) : null}
      </ModalBody>
      <ModalFooter>
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          ביטול
        </button>
        <button type="button" className={buttonClass('primary')} disabled={!count || importChairs.isPending || Boolean(confirm)} onClick={() => void submit()}>
          {importChairs.isPending ? 'מייבאים…' : count ? `ייבוא ${count === 1 ? 'כיסא אחד' : `${count} כיסאות`}` : 'ייבוא'}
        </button>
      </ModalFooter>
    </Modal>
  );
}
