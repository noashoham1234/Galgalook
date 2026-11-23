import { WifiOff } from 'lucide-react';
import { common } from '../i18n/he.ts';
import { useOnlineStatus } from '../lib/useOnlineStatus.ts';

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div role="alert" className="flex items-center gap-2 bg-red-700 px-4 py-2 text-sm font-medium text-white">
      <WifiOff aria-hidden="true" className="size-4 shrink-0" />
      <span>{common.offline}</span>
    </div>
  );
}
