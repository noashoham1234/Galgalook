import { RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { buttonClass } from '../components/ui.ts';

/**
 * Registers the service worker (app-shell caching only) and asks the user
 * before switching to a new version, so an open form is never reloaded silently.
 */
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div
      role="alert"
      className="fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-md flex-wrap items-center gap-3 rounded-xl border border-navy-200 bg-white p-4 shadow-xl lg:bottom-6"
    >
      <RefreshCw aria-hidden="true" className="size-5 text-teal-700" />
      <p className="flex-1 font-medium text-navy-900">גרסה חדשה של Wheelit זמינה.</p>
      <button type="button" className={buttonClass('ghost')} onClick={() => setNeedRefresh(false)}>
        אחר כך
      </button>
      <button type="button" className={buttonClass('primary')} onClick={() => void updateServiceWorker(true)}>
        רענון
      </button>
    </div>
  );
}
