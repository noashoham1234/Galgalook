import { RECEIPT_PRIVACY_NOTE, RECEIPT_SCAN_MESSAGES, type ReceiptFileType, type ReceiptSuggestion } from '@galgalook/shared';
import { Camera, FileText, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../api/http.ts';
import { usePurchaseDocument, useReceiptScan } from '../../api/orders.ts';
import { useReceiptReading } from '../../api/settings.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { LoadingState } from '../../components/States.tsx';
import { buttonClass } from '../../components/ui.ts';
import { prepareReceiptFile, ReceiptFileError } from '../../lib/receiptFile.ts';

/**
 * "צילום קבלה" (Phase 5c): choose / photograph a receipt → it is read on the server → `onRead` gets
 * the suggestion and the file (to keep with the order when it is saved). Not shown at all when the
 * server has no reader (no API key). Nothing is saved here.
 */
export function ReceiptScanButton({ onRead }: { onRead: (suggestion: ReceiptSuggestion, file: string) => void }) {
  const enabled = useReceiptReading();
  const scan = useReceiptScan();
  const input = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!enabled) return null;
  const busy = preparing || scan.isPending;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setPreparing(true);
      const dataUrl = await prepareReceiptFile(file);
      setPreparing(false);
      const suggestion = await scan.mutateAsync(dataUrl);
      if (suggestion.lines.length === 0) setError(RECEIPT_SCAN_MESSAGES.nothing);
      else onRead(suggestion, dataUrl);
    } catch (e) {
      setError(e instanceof ReceiptFileError || e instanceof ApiError ? e.message : RECEIPT_SCAN_MESSAGES.failed);
    } finally {
      setPreparing(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="space-y-1.5 rounded-lg border border-dashed border-navy-300 p-3" data-receipt-scan>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        hidden
        data-receipt-input
        onChange={(e) => void choose(e.target.files?.[0])}
      />
      <button type="button" className={buttonClass('secondary')} disabled={busy} onClick={() => input.current?.click()}>
        <Camera aria-hidden="true" className="size-5" />
        {busy ? 'קוראים את הקבלה…' : 'צילום קבלה'}
      </button>
      <p className="text-sm text-navy-600">{RECEIPT_PRIVACY_NOTE}</p>
      {error ? (
        <p role="alert" className="text-sm font-medium text-red-700" data-receipt-error>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** "מולא מהקבלה – יש לבדוק לפני השמירה" + notes (supplier not in the list, lines left out…). */
export function ReceiptFilledBanner({ suggestion, children }: { suggestion: ReceiptSuggestion; children?: ReactNode }) {
  return (
    <div role="status" className="space-y-1 rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300 ring-inset" data-receipt-filled>
      <p className="font-semibold">מולא מהקבלה – יש לבדוק לפני השמירה.</p>
      {!suggestion.supplierId && suggestion.supplierName ? <p>בקבלה מופיע ספק: {suggestion.supplierName} – לא נמצא ברשימה.</p> : null}
      {suggestion.documentNumber ? <p className="text-sm">מספר מסמך בקבלה: {suggestion.documentNumber}</p> : null}
      {children}
    </div>
  );
}

/** The receipt that will be kept with the order / receiving, with "הסרה" (then only the filled fields stay). */
export function ReceiptKeptNote({ what, onRemove }: { what: string; onRemove: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-navy-800" data-receipt-kept>
      <FileText aria-hidden="true" className="size-4" />
      הקבלה תישמר עם {what}.
      <button type="button" className="inline-flex items-center gap-1 text-teal-800 underline underline-offset-2" onClick={onRemove}>
        <X aria-hidden="true" className="size-4" />
        לא לשמור את הקבלה
      </button>
    </p>
  );
}

/** Opens a kept receipt file: a photo in a dialog, a PDF inside it too (with "פתיחה בלשונית חדשה"). */
/** `mimeType` may be left out: it is then read from the loaded file. */
export function DocumentButton({ id, mimeType: known, label }: { id: string; mimeType?: ReceiptFileType; label: string }) {
  const [open, setOpen] = useState(false);
  const doc = usePurchaseDocument(open ? id : null);
  const mimeType = known ?? doc.data?.mimeType;
  const openPdfTab = () => {
    if (!doc.data) return;
    const bytes = Uint8Array.from(atob(doc.data.dataUrl.split(',')[1] ?? ''), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  return (
    <>
      <button type="button" className={buttonClass('secondary', 'min-h-10')} onClick={() => setOpen(true)}>
        <FileText aria-hidden="true" className="size-5" />
        {label}
      </button>
      {open ? (
        <Modal open onClose={() => setOpen(false)} title={label} size="lg">
          <ModalBody className="pt-2">
            {doc.isPending ? (
              <LoadingState label="טוען את הקבלה…" />
            ) : doc.isError ? (
              <p className="text-red-700">לא הצלחנו לפתוח את הקובץ.</p>
            ) : mimeType === 'application/pdf' ? (
              <object data={doc.data.dataUrl} type="application/pdf" className="h-[60dvh] w-full" aria-label={label}>
                <p>אי אפשר להציג את הקובץ כאן. אפשר לפתוח אותו בלשונית חדשה.</p>
              </object>
            ) : (
              <img src={doc.data.dataUrl} alt={label} className="mx-auto max-h-[70dvh] w-auto" data-receipt-image />
            )}
          </ModalBody>
          <ModalFooter>
            {mimeType === 'application/pdf' && doc.data ? (
              <button type="button" className={buttonClass('secondary')} onClick={openPdfTab}>
                פתיחה בלשונית חדשה
              </button>
            ) : null}
            <button type="button" className={buttonClass('primary')} onClick={() => setOpen(false)}>
              סגירה
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
    </>
  );
}
