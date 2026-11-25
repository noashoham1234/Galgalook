import { chairQrLink } from '@galgalook/shared';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../../api/http.ts';
import { useRotateWheelchairQr } from '../../api/hooks.ts';
import { useQrLinkBase } from '../../api/settings.ts';
import { useCan, useDeniedHint } from '../../auth/useCan.ts';
import { ConfirmDialog } from '../../components/Modal.tsx';
import { QrCode } from '../../components/QrCode.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';

/**
 * The chair's QR code (the same one printed on its label) and, for the physio
 * manager, "החלפת קוד QR" – for a damaged or lost label. The old label stops
 * working at once, so a new one must be printed.
 */
export function ChairQrSection({ chairId, assetCode, qrToken }: { chairId: string; assetCode: string; qrToken: string }) {
  const link = chairQrLink(useQrLinkBase(), qrToken);
  const allowed = useCan('qr.rotate');
  const deniedHint = useDeniedHint();
  const rotate = useRotateWheelchairQr(chairId);
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);

  const doRotate = async () => {
    if (rotate.isPending) return;
    try {
      await rotate.mutateAsync();
      toast.show(`קוד ה-QR של ${assetCode} הוחלף. המדבקה הישנה כבר לא פועלת – יש להדפיס מדבקה חדשה.`, 'success');
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'ההחלפה נכשלה. נסו שוב.', 'error');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <QrCode value={link} label={`קוד QR של הכיסא ${assetCode}`} className="size-44 rounded-lg ring-1 ring-navy-100" />
      <p className="ltr-nums text-lg font-bold text-navy-950">{assetCode}</p>
      <p className="text-sm text-navy-600">סריקת הקוד בטלפון פותחת את דף הכיסא. הקוד אינו מכיל פרטי מטופל.</p>
      <span className="inline-flex flex-col items-center gap-1">
        <button type="button" className={buttonClass('secondary')} disabled={!allowed || rotate.isPending} onClick={() => setConfirming(true)}>
          <RefreshCw aria-hidden="true" className="size-5" />
          החלפת קוד QR
          {!allowed ? <span className="sr-only"> – {deniedHint}</span> : null}
        </button>
        {!allowed ? (
          <span aria-hidden="true" className="max-w-64 text-xs text-navy-600">
            {deniedHint}
          </span>
        ) : null}
      </span>
      <ConfirmDialog
        open={confirming}
        title={`החלפת קוד ה-QR של ${assetCode}`}
        message="המדבקה הנוכחית על הכיסא תפסיק לעבוד מיד. השתמשו בזה כשמדבקה נפגעה או אבדה, ואז הדביקו מדבקה חדשה."
        confirmLabel={rotate.isPending ? 'מחליפים…' : 'החלפת הקוד'}
        confirmVariant="danger"
        onConfirm={() => void doRotate()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
