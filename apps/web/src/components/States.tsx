import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { common } from '../i18n/he.ts';
import { buttonClass } from './ui.ts';

export function LoadingState({ label = common.loading }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-16 text-navy-600">
      <Loader2 aria-hidden="true" className="size-6 animate-spin" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
      <Inbox aria-hidden="true" className="size-10 text-navy-300" />
      <p className="text-lg font-semibold text-navy-900">{title}</p>
      {description ? <p className="max-w-md text-navy-600">{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({
  title = common.errorTitle,
  description = common.errorBody,
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-16 text-center">
      <AlertTriangle aria-hidden="true" className="size-10 text-red-600" />
      <p className="text-lg font-semibold text-navy-900">{title}</p>
      <p className="max-w-md text-navy-600">{description}</p>
      {onRetry ? (
        <button type="button" className={buttonClass('secondary')} onClick={onRetry}>
          {common.retry}
        </button>
      ) : null}
    </div>
  );
}
