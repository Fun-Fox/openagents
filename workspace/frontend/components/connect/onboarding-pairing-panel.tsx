'use client';

import type { DeviceSetupMethod } from '@/components/layout/layout-context';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Info, RefreshCw } from 'lucide-react';
import { AgentJoinInstruction } from '@/components/connect/agent-join-instruction';
import { HIDDEN_SETUP_METHODS, OnboardingSetupMethod } from '@/components/connect/onboarding-setup-method';
import { TerminalCopyButton } from '@/components/connect/terminal-copy-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useIsMobileDevice } from '@/hooks/use-mobile-device';
import { useWorkspaceOptional } from '@/lib/workspace-context';
import { desktopDownloads } from '@/lib/desktop-downloads';
import { useT } from '@/lib/i18n';
import type { PairingCode } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

type Shell = 'unix' | 'powershell' | 'cmd';

/** A method without a card in the chooser (desktop app, third-party agent) opens the command line instead. */
function offeredMethod(method: DeviceSetupMethod | undefined): DeviceSetupMethod {
  return method && !HIDDEN_SETUP_METHODS.includes(method) ? method : 'terminal';
}

function SetupCommand({ command, disabled = false }: { command: string; disabled?: boolean }) {
  const t = useT();
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl bg-[#101828] p-2.5 text-slate-100">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap py-1 text-sm leading-6">{command}</code>
      <TerminalCopyButton text={command} label="onboarding.copyCommand" ariaLabel={t('connect.nodeCopyCommand')} disabled={disabled} />
    </div>
  );
}

/** Same box, but multi-line: `display` is what a screenshot shows, `copy` is what lands on the clipboard. */
function SetupCommandBlock({ display, copy, disabled = false }: { display: string; copy?: string; disabled?: boolean }) {
  const t = useT();
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-xl bg-[#101828] p-2.5 text-slate-100">
      <pre className="min-w-0 flex-1 overflow-x-auto py-1 font-mono text-xs leading-6 whitespace-pre">{display}</pre>
      <TerminalCopyButton text={copy ?? display} label="onboarding.copyCommand" ariaLabel={t('connect.nodeCopyCommand')} disabled={disabled} />
    </div>
  );
}

/** Guided setup: one installation path at a time, followed by a clear next step. */
export function OnboardingPairingPanel({ pairing, onDismiss, onRegenerate, regenerating = false, methodRequest, stepLabel, onMethodChange }: {
  pairing: PairingCode;
  onDismiss?: () => void;
  onRegenerate?: () => void;
  regenerating?: boolean;
  methodRequest?: { method: DeviceSetupMethod } | null;
  onMethodChange?: (method: DeviceSetupMethod) => void;
  /** Small label above the title; defaults to the first-run "Step 1 of 2" label. */
  stepLabel?: string;
}) {
  const t = useT();
  const isMobile = useIsMobileDevice();
  const [method, setMethod] = useState<DeviceSetupMethod>(offeredMethod(methodRequest?.method));
  // Whether the picked method's steps are unfolded; any new pick or request reopens them.
  const [detailsOpen, setDetailsOpen] = useState(true);
  const appliedMethodRequest = useRef(methodRequest);
  useEffect(() => {
    if (methodRequest && methodRequest !== appliedMethodRequest.current) {
      appliedMethodRequest.current = methodRequest;
      setMethod(offeredMethod(methodRequest.method));
      setDetailsOpen(true);
    }
  }, [methodRequest]);
  const [now, setNow] = useState(Date.now);
  const { isCopied, copyToClipboard } = useCopyToClipboard();
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const remaining = new Date(pairing.expiresAt).getTime() - now;
  const expired = remaining <= 0;
  const terminal = method === 'terminal';
  const fromAgent = method === 'agent';
  const expiryBadge = (
    <Badge variant={expired ? 'destructive' : remaining < 300000 ? 'warning' : 'secondary'} role="timer">
      {expired ? t('connect.nodePairingExpired') : t('connect.nodePairingExpires', { minutes: Math.max(1, Math.ceil(remaining / 60000)) })}
    </Badge>
  );
  const [shell, setShell] = useState<Shell>(() =>
    typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent) ? 'powershell' : 'unix');
  // Optional: outside a provider the panel still renders, just without a real token.
  const wsCtx = useWorkspaceOptional();
  const workspace = wsCtx?.workspace;
  const token = wsCtx?.token || '';
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  // Where devices and the CLI reach this deployment, when that is not the
  // browser's own origin (self-hosted: plaintext for devices, HTTPS for people).
  const deviceEndpoint = process.env.NEXT_PUBLIC_DEVICE_ENDPOINT || '';
  const workspaceKey = workspace?.slug || workspace?.workspaceId || '';
  const maskedToken = token && token.length > 16
    ? `${token.slice(0, 8)}${'•'.repeat(8)}${token.slice(-4)}`
    : (token || '');
  // One `export`/`$env:`/`set` flavour per shell — copy gives the real token, the
  // screen shows it masked so a screenshot does not leak it.
  const envHost = deviceEndpoint || origin;
  const envLines = (secret: string) => (shell === 'unix'
    ? [`export OPENAGENTS_ENDPOINT="${envHost}"`, `export OPENAGENTS_WORKSPACE_ID="${workspaceKey}"`,
       `export OPENAGENTS_WORKSPACE_TOKEN="${secret}"`, 'export OPENAGENTS_AGENT_NAME="my-agent"']
    : shell === 'powershell'
      ? [`$env:OPENAGENTS_ENDPOINT="${envHost}"`, `$env:OPENAGENTS_WORKSPACE_ID="${workspaceKey}"`,
         `$env:OPENAGENTS_WORKSPACE_TOKEN="${secret}"`, '$env:OPENAGENTS_AGENT_NAME="my-agent"']
      : [`set OPENAGENTS_ENDPOINT=${envHost}`, `set OPENAGENTS_WORKSPACE_ID=${workspaceKey}`,
         `set OPENAGENTS_WORKSPACE_TOKEN=${secret}`, 'set OPENAGENTS_AGENT_NAME=my-agent']);
  const envDisplay = envLines(maskedToken || '…').join('\n');
  const envCopy = envLines(token || '<workspace-token>').join('\n');
  const connectCommand = `agn device connect ${pairing.code}`;

  const details = fromAgent ? (
    <div className="min-w-0 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold leading-7">{t('connect.agentJoinStepTitle')}</h3>
        {expiryBadge}
      </div>
      <AgentJoinInstruction code={pairing.code} disabled={expired} />
      {/* The join command needs a shell with network. Each agent's sandbox or
          permission prompts can block it, so say how to allow it in each. */}
      <div role="note" className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <Info className="mt-1 size-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p>{t('connect.agentJoinAccess')}</p>
          <ul className="mt-0.5 list-disc pl-4">
            <li>{t('connect.agentJoinAccessCodex')}</li>
            <li>{t('connect.agentJoinAccessClaude')}</li>
            <li>{t('connect.agentJoinAccessOpenCode')}</li>
          </ul>
        </div>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">{t('connect.agentJoinHint')}</p>
    </div>
  ) : (
    <div className="space-y-6">
      <div className="flex gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">1</span>
        <div className="min-w-0 flex-1 space-y-2.5">
          <h3 className="text-sm font-semibold leading-7">{t(terminal ? 'onboarding.installCliTitle' : 'onboarding.installAppTitle')}</h3>
          {terminal ? (
            <SetupCommand command="npm i -g @openagents-org/agent-launcher" />
          ) : isMobile ? (
            <p className="rounded-xl bg-muted/50 p-3 text-sm leading-6 text-muted-foreground">{t('onboarding.useComputerHint')}</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              {desktopDownloads(t).map((d) => (
                <a key={d.os} href={d.href} target="_blank" rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg border px-3 py-3 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-primary/5">
                  <img src={`/icons/platforms/${d.platform === 'macos' ? 'apple' : 'windows'}.svg`}
                    alt="" aria-hidden="true" width={14} height={14}
                    className="size-3.5 shrink-0 object-contain opacity-70 dark:invert" />{d.os}
                </a>
              ))}
            </div>
          )}
          <p className="text-sm leading-6 text-muted-foreground">{t(terminal ? 'onboarding.installCliHint' : 'onboarding.installAppHint')}</p>
        </div>
      </div>

      {terminal && (
        <div className="flex gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">2</span>
          <div className="min-w-0 flex-1 space-y-2.5">
            <h3 className="text-sm font-semibold leading-7">{t('onboarding.envTitle')}</h3>
            <ToggleGroup type="single" variant="outline" size="sm" value={shell} aria-label={t('onboarding.envShell')}
              // Pressing the picked shell again would clear it; one is always picked.
              onValueChange={(next) => { if (next) setShell(next as Shell); }}>
              {(['unix', 'powershell', 'cmd'] as const).map((value) => (
                <ToggleGroupItem key={value} value={value} className="text-xs">
                  {t(value === 'unix' ? 'onboarding.shellUnix' : value === 'powershell' ? 'onboarding.shellPowershell' : 'onboarding.shellCmd')}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <SetupCommandBlock display={envDisplay} copy={envCopy} />
            <p className="text-sm leading-6 text-muted-foreground">{t('onboarding.envHint')}</p>
            {deviceEndpoint && (
              <p className="text-sm leading-6 text-muted-foreground">{t('onboarding.deviceEndpointHint', { endpoint: deviceEndpoint })}</p>
            )}
          </div>
        </div>
      )}

      <div className="flex gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">{terminal ? 3 : 2}</span>
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold leading-7">{t(terminal ? 'onboarding.connectCliTitle' : 'onboarding.enterAppCode')}</h3>
            {expiryBadge}
          </div>
          <button type="button" onClick={() => copyToClipboard(pairing.code)} disabled={expired} aria-label={t('connect.nodeCopyCode')}
              className="group flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border bg-muted/30 px-3 py-4 transition-colors hover:border-foreground/30 hover:bg-muted/60 disabled:opacity-40">
              <span className="font-mono text-2xl font-semibold tracking-[0.12em] tabular-nums sm:text-3xl">{pairing.code}</span>
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground group-hover:text-foreground">
                {isCopied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                {t(isCopied ? 'onboarding.codeCopied' : 'onboarding.copyCode')}
              </span>
          </button>
          {terminal && <SetupCommandBlock display={connectCommand} disabled={expired} />}
          <p className="text-sm leading-6 text-muted-foreground">{t(terminal ? 'onboarding.connectCliHint' : 'onboarding.enterAppCodeHint')}</p>
        </div>
      </div>
    </div>
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-background shadow-sm" aria-label={t('onboarding.setupComputer')}>
      <div className="px-5 py-5 sm:px-6">
        <p className="mb-2 text-xs font-medium text-muted-foreground">{stepLabel ?? t('onboarding.deviceStepLabel')}</p>
        <h2 className="text-lg font-semibold tracking-tight">{t('onboarding.setupComputer')}</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{t('onboarding.setupComputerHint')}</p>
        <OnboardingSetupMethod value={method} details={details} detailsOpen={detailsOpen} onToggleDetails={() => setDetailsOpen((open) => !open)}
          onChange={(next) => { setMethod(next); setDetailsOpen(true); onMethodChange?.(next); }} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-muted/25 px-5 py-3 sm:px-6">
        <div className="flex min-w-44 flex-1 items-start gap-3" role="status">
          {!expired && <Spinner aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
          <div>
            <p className="text-sm font-medium">{t(expired ? 'connect.nodePairingExpired' : fromAgent ? 'connect.agentJoinWaiting' : 'onboarding.waitingComputerHint')}</p>
            {(expired || fromAgent) && (
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {t(expired ? (onRegenerate ? 'onboarding.renewCodeHint' : 'onboarding.expiredHint') : 'connect.agentJoinNext')}
              </p>
            )}
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          {expired && onRegenerate && (
            <Button size="sm" onClick={onRegenerate} disabled={regenerating} aria-busy={regenerating}>
              <RefreshCw data-icon="inline-start" aria-hidden="true" className={cn(regenerating && 'animate-spin')} />
              {t(regenerating ? 'connect.nodeGenerating' : 'onboarding.newPairingCode')}
            </Button>
          )}
          {onDismiss && <Button type="button" variant="ghost" size="sm" onClick={onDismiss} className="text-muted-foreground">{t('connect.nodeCancel')}</Button>}
        </div>
      </div>
    </section>
  );
}
