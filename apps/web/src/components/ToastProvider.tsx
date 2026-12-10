import { CheckCircle2, ExternalLink, Info, Printer, Undo2, X, XCircle } from 'lucide-react';

const ACTION_ICONS = { print: Printer, open: ExternalLink, undo: Undo2 } as const;
const ACTION_CLASSES = {
  button: 'mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-navy-900 px-3 font-medium text-white hover:bg-navy-800',
  secondary: 'mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-navy-300 bg-white px-3 font-medium text-navy-900 hover:bg-navy-50',
  link: 'inline-flex min-h-10 items-center gap-1.5 text-sm font-medium underline underline-offset-2',
} as const;

function ActionIcon({ icon }: { icon?: keyof typeof ACTION_ICONS }) {
  if (!icon) return null;
  const Icon = ACTION_ICONS[icon];
  return <Icon aria-hidden="true" className="size-4" data-toast-icon={icon} />;
}
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { CodeText } from './CodeText.tsx';
import { ToastContext, type ToastKind, type ToastOptions } from './toast-context.ts';

interface ToastItem extends ToastOptions {
  id: number;
  message: string;
  kind: ToastKind;
}

const kindStyles: Record<ToastKind, string> = {
  success: 'border-teal-300 bg-teal-50 text-teal-900',
  error: 'border-red-300 bg-red-50 text-red-900',
  info: 'border-navy-200 bg-white text-navy-900',
};

const kindIcons = { success: CheckCircle2, error: XCircle, info: Info } as const;

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (message: string, kind: ToastKind = 'success', options: ToastOptions = {}) => {
      const id = nextId++;
      // One message at a time (user, 2026-12-10): a new one replaces the previous at once – except an
      // error, which is never replaced by an ordinary message (and never closes by itself).
      setToasts((list) => (kind === 'error' ? [{ id, message, kind, ...options }] : [...list.filter((t) => t.kind === 'error'), { id, message, kind, ...options }]));
      // Information and success disappear by themselves (5 s, or longer when asked); an error stays until it is closed.
      if (kind !== 'error') window.setTimeout(() => dismiss(id), options.durationMs ?? 5000);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        data-testid="toasts"
        // At the top, under the top bar (decided 2026-11-29): never over the cards of the board or the bottom bar.
        className="pointer-events-none fixed inset-x-0 top-[calc(4.75rem+env(safe-area-inset-top))] z-50 flex flex-col items-center gap-2 px-4 lg:top-24"
      >
        {toasts.map((t) => {
          const Icon = kindIcons[t.kind];
          return (
            <div
              key={t.id}
              data-toast
              className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-lg border px-4 py-3 shadow-lg ${kindStyles[t.kind]}`}
            >
              {/* X first = the top right corner (RTL, user 2026-12-10). */}
              <button type="button" onClick={() => dismiss(t.id)} className="-ms-1 -mt-0.5 shrink-0 rounded p-1 hover:bg-black/5" aria-label="סגירת הודעה" data-toast-close>
                <X aria-hidden="true" className="size-4" />
              </button>
              <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="whitespace-pre-line font-medium">
                  <CodeText text={t.message} />
                </p>
                {t.details ? (
                  <p className="whitespace-pre-line">
                    <CodeText text={t.details} />
                  </p>
                ) : null}
                {t.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      dismiss(t.id);
                      t.action!.onClick();
                    }}
                    className={ACTION_CLASSES[t.action.variant ?? 'link']}
                    data-toast-action={t.action.variant ?? 'link'}
                  >
                    <ActionIcon icon={t.action.icon} />
                    {t.action.label}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
