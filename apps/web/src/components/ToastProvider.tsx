import { CodeText } from './CodeText.tsx';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ToastContext, type ToastKind } from './toast-context.ts';

interface ToastItem {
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
    (message: string, kind: ToastKind = 'success') => {
      const id = nextId++;
      setToasts((list) => [...list, { id, message, kind }]);
      // Information and success disappear after 5 seconds; an error stays until it is closed.
      if (kind !== 'error') window.setTimeout(() => dismiss(id), 5000);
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
        className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
      >
        {toasts.map((t) => {
          const Icon = kindIcons[t.kind];
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg border px-4 py-3 shadow-lg ${kindStyles[t.kind]}`}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <p className="flex-1">
                <CodeText text={t.message} />
              </p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="rounded p-1 hover:bg-black/5"
                aria-label="סגירת הודעה"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
