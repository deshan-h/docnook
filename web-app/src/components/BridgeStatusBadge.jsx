import { Wifi, WifiOff } from 'lucide-react';

export default function BridgeStatusBadge({
  online,
  onlineLabel = 'Desktop App Connected',
  offlineLabel = 'Browser Mode',
}) {
  if (online) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900">
        <Wifi className="h-3.5 w-3.5" />
        {onlineLabel}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900">
      <WifiOff className="h-3.5 w-3.5" />
      {offlineLabel}
    </span>
  );
}
