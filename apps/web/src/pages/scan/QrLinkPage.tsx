import { isQrToken, QR_NOT_FOUND_MESSAGE } from '@galgalook/shared';
import { ScanLine } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router';
import { useQrLookup } from '../../api/hooks.ts';
import { NotFoundError } from '../../api/types.ts';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { useIsPhone } from '../../lib/device.ts';

/**
 * Target of a QR label: /c/<token>. Login comes first (RequireAuth returns
 * here afterwards); then the chair page replaces this address in the history.
 */
export function QrLinkPage() {
  const { token } = useParams();
  const valid = Boolean(token && isQrToken(token));
  const phone = useIsPhone();
  const lookup = useQrLookup(valid ? token : undefined);

  if (valid && lookup.isSuccess) return <Navigate to={`/wheelchairs/${lookup.data.id}`} replace />;

  const notFound = !valid || lookup.error instanceof NotFoundError;
  return (
    <>
      <PageHeader title="פתיחת כיסא מסריקה" />
      <section className={cardClass}>
        {notFound ? (
          <EmptyState
            title="המדבקה לא מזוהה"
            description={QR_NOT_FOUND_MESSAGE}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {phone ? (
                  <Link to="/scan" className={buttonClass('primary')}>
                    <ScanLine aria-hidden="true" className="size-5" />
                    סריקה חוזרת
                  </Link>
                ) : null}
                <Link to="/wheelchairs" className={buttonClass('secondary')}>
                  חיפוש ברשימת הכיסאות
                </Link>
              </div>
            }
          />
        ) : lookup.isError ? (
          <ErrorState onRetry={() => void lookup.refetch()} />
        ) : (
          <LoadingState label="פותחים את דף הכיסא…" />
        )}
      </section>
    </>
  );
}
