'use client';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';
import { useWorkspace } from '@/lib/workspace-context';

/**
 * What to do about a device that stopped checking in. The connector on it
 * recovers by itself after a network drop or a wake from sleep, so the steps
 * cover what it cannot fix: the app closed, the connector stopped, or the
 * device joined to a different workspace. Shown under the device's last
 * reported agents, which is all the workspace knows until it is back.
 *
 * When the page is open on that very computer (`onReconnect`), the generic
 * steps are replaced by one action: pair this same device again, which starts
 * its connector without creating a second device.
 */
export function NodeOfflineHelp({ onReconnect }: { onReconnect?: () => void }) {
  const t = useT();
  const { workspace } = useWorkspace();

  if (onReconnect) {
    return (
      <Alert data-testid="node-offline-this-computer">
        <WifiOff className="text-warning" />
        <AlertTitle>{t('connect.nodeThisComputerOfflineTitle')}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2 text-xs">
          <p>{t('connect.nodeThisComputerOfflineBody')}</p>
          <Button variant="outline" size="sm" onClick={onReconnect}>
            <RefreshCw data-icon="inline-start" />{t('connect.nodeReconnectThisComputer')}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const steps = [
    t('connect.nodeOfflineStepOpen'),
    t('connect.nodeOfflineStepConnector'),
    t('connect.nodeOfflineStepWorkspace', { workspace: workspace?.name || t('nav.workspaceFallback') }),
  ];
  return (
    <Alert data-testid="node-offline-help">
      <WifiOff className="text-warning" />
      <AlertTitle>{t('connect.nodeOfflineTitle')}</AlertTitle>
      <AlertDescription className="flex flex-col gap-1.5 text-xs">
        <p>{t('connect.nodeOfflineActionHint')}</p>
        <ol className="flex list-decimal flex-col gap-0.5 ps-4">
          {steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        <p>{t('connect.nodeOfflineStayOnline')}</p>
      </AlertDescription>
    </Alert>
  );
}
