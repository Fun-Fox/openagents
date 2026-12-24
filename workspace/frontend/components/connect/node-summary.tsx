'use client';
import { useState } from 'react';
import { ArrowUpCircle, ChevronRight, HardDrive, Laptop, Monitor, RefreshCw, Server, Trash2 } from 'lucide-react';
import { AgentIcon } from '@/components/icons/agent-icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { WithTooltip } from '@/components/ui/with-tooltip';
import { CliUpdatesDialog } from '@/components/connect/cli-updates-dialog';
import { useFormatters, useT } from '@/lib/i18n';
import type { CliUpdate } from '@/lib/agent-cli-updates';
import { expectedLauncherVersion, launcherOutdated } from '@/lib/launcher-version';
import type { NodeAgent, WorkspaceNode } from '@/lib/types';
import { cn } from '@/lib/utils';
import { destructiveIconClass } from '@/lib/destructive-icon';

function DeviceIcon({ deviceType }: { deviceType: string }) {
  switch (deviceType) {
    case 'server': return <Server />;
    case 'laptop': return <Laptop />;
    case 'desktop': return <Monitor />;
    default: return <HardDrive />;
  }
}

function deviceLabel(t: ReturnType<typeof useT>, deviceType: string) {
  switch (deviceType) {
    case 'server': return t('connect.nodeDeviceServer');
    case 'laptop': return t('connect.nodeDeviceLaptop');
    case 'desktop': return t('connect.nodeDeviceDesktop');
    default: return t('connect.nodeDeviceUnknown');
  }
}

/** Agent marks shown on the collapsed row before the rest fold into "+N". */
const PREVIEW_AGENTS = 5;

/**
 * A device's summary row: what it is, what runs on it at a glance, whether it
 * is online — and the two things to do with the device itself, remove it or
 * open its agents.
 */
export function NodeSummary({
  node,
  agents,
  isThisComputer,
  expanded,
  busy,
  agentStatusLabel,
  onExpand,
  onRemove,
  cliUpdates = [],
  onReconnect,
}: {
  node: WorkspaceNode;
  agents: NodeAgent[];
  isThisComputer: boolean;
  expanded: boolean;
  busy: boolean;
  agentStatusLabel: (status: string) => string;
  onExpand: () => void;
  onRemove: () => void;
  /** Agent CLIs on this device that are behind their npm release. */
  cliUpdates?: CliUpdate[];
  /** Offered only for this computer while its connector is down. */
  onReconnect?: () => void;
}) {
  const t = useT();
  const { timeAgo } = useFormatters();
  const [showCliUpdates, setShowCliUpdates] = useState(false);
  const online = node.status === 'online';
  // This browser is on this device but its connector is not checking in:
  // neither "online" nor a plain "offline" others can act on.
  const offlineHere = isThisComputer && !online;
  const previewAgents = agents.slice(0, PREVIEW_AGENTS);
  const extraAgents = agents.length - previewAgents.length;
  const runningCount = agents.filter((a) => a.status === 'running').length;
  const controls = `device-agents-${node.nodeId}`;

  return (
    <div className="flex w-full items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50">
      <button
        onClick={onExpand}
        aria-expanded={expanded}
        aria-controls={controls}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
      >
        <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground [&_svg]:size-5">
          <DeviceIcon deviceType={node.deviceType} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{node.name}</span>
            <Badge variant="secondary">{deviceLabel(t, node.deviceType)}</Badge>
            {isThisComputer && (
              <Badge variant="outline" data-testid="node-this-computer">{t('nav.thisComputer')}</Badge>
            )}
            {/* The connector on this device is older than the workspace's own:
                upgrading it is a command on the device, so this only says so. */}
            {launcherOutdated(node.launcherVersion) && (
              <WithTooltip label={t('connect.launcherUpdateHint')}>
                <Badge variant="warning">{t('connect.launcherUpdate', { latest: expectedLauncherVersion() })}</Badge>
              </WithTooltip>
            )}
          </div>
          <div className="text-xs text-muted-foreground">{t('connect.nodePrivateConnection')}</div>
          {agents.length > 0 ? (
            // What runs here at a glance: overlapping type marks and a count.
            <div className="flex items-center gap-2">
              <div className="flex *:not-first:-ml-1.5">
                {previewAgents.map((a) => (
                  <WithTooltip key={a.name} label={`${a.displayName ? `${a.displayName} (@${a.name})` : `@${a.name}`} · ${a.type} · ${agentStatusLabel(a.status)}`}><div className="relative flex" role="img" aria-label={`${a.displayName ? `${a.displayName} (@${a.name})` : `@${a.name}`} · ${a.type} · ${agentStatusLabel(a.status)}`}>
                    <AgentIcon name={a.type} size={20} chip className="outline-2 outline-background" />
                    <span className={cn(
                      'absolute -right-0.5 -bottom-0.5 size-1.5 rounded-full ring-2 ring-background',
                      online && a.status === 'running' ? 'bg-success' : 'bg-muted-foreground/60',
                    )} />
                  </div></WithTooltip>
                ))}
                {extraAgents > 0 && (
                  <div className="flex h-5 min-w-5 items-center justify-center rounded-md bg-muted px-1 text-xs font-medium text-muted-foreground outline-2 outline-background">
                    +{extraAgents}
                  </div>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {!online
                  ? t('connect.nodeLastReportedAgentCount', { count: agents.length })
                  : runningCount > 0
                    ? t('connect.nodeCountRunning', { count: runningCount })
                    : `${agents.length} ${t('connect.nodeAgents').toLowerCase()}`}
              </span>
            </div>
          ) : (node.os || node.launcherVersion) && (
            <div className="flex items-center gap-1.5">
              {node.os && <Badge variant="outline" className="font-normal text-muted-foreground">{node.os}</Badge>}
              {node.launcherVersion && <Badge variant="outline" className="font-normal text-muted-foreground">v{node.launcherVersion}</Badge>}
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={online ? 'success' : 'secondary'} data-testid={offlineHere ? 'node-this-computer-offline' : undefined}>
            <span className={cn('size-1.5 rounded-full', online ? 'animate-pulse bg-success' : 'bg-muted-foreground/60')} />
            {online
              ? t('connect.nodeStatusOnline')
              : offlineHere
                ? t('connect.nodeStatusThisComputerOffline')
                : t('connect.nodeStatusOffline')}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {node.lastHeartbeatAt
              ? t('connect.nodeLastSeen', { time: timeAgo(node.lastHeartbeatAt) })
              : t('connect.nodeNeverSeen')}
          </span>
        </div>
      </button>
      {/* An agent CLI here is behind npm: the upgrade runs on that device, so
          this opens the full commands to copy and paste there. Kept outside the
          row button — a button inside a button is neither valid nor clickable. */}
      {cliUpdates.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs text-warning hover:text-warning"
          onClick={() => setShowCliUpdates(true)}
        >
          <ArrowUpCircle className="size-3.5" />
          {t('connect.cliUpdateCount', { count: cliUpdates.length })}
        </Button>
      )}
      <CliUpdatesDialog updates={cliUpdates} open={showCliUpdates} onOpenChange={setShowCliUpdates} />
      {/* This computer, connector down: bring it back without unpairing. */}
      {offlineHere && onReconnect && (
        <WithTooltip label={t('connect.nodeReconnectThisComputer')}><Button
              variant="ghost"
              size="icon-sm"
              onClick={onReconnect}
              aria-label={t('connect.nodeReconnectThisComputer')}
            >
              <RefreshCw />
            </Button></WithTooltip>
      )}
      {/* Remove the device — always on offer, offline devices included. */}
      <WithTooltip label={t('connect.nodeRemove')}><Button
            variant="ghost"
            size="icon-sm"
            className={destructiveIconClass}
            onClick={onRemove}
            disabled={busy}
            aria-label={t('connect.nodeRemove')}
          >
            <Trash2 />
          </Button></WithTooltip>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onExpand}
        aria-expanded={expanded}
        aria-controls={controls}
        aria-label={t('connect.nodeToggleDetails')}
        className="text-muted-foreground"
      >
        <ChevronRight className={cn('transition-transform', expanded && 'rotate-90')} />
      </Button>
    </div>
  );
}
