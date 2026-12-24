'use client';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import type { CliUpdate } from '@/lib/agent-cli-updates';
import { useT } from '@/lib/i18n';

/** Copies the whole command block, so a device owner can paste it as it stands. */
function CommandBlock({ update }: { update: CliUpdate }) {
  const t = useT();
  const { isCopied, copyToClipboard } = useCopyToClipboard();
  return (
    <div className="rounded-md border bg-muted/40">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-1.5">
        <span className="text-xs font-medium">{update.label}</span>
        <span className="text-xs text-muted-foreground">{update.current} → {update.latest}</span>
      </div>
      <pre className="overflow-x-auto px-3 py-2 font-mono text-xs">{update.command}</pre>
      <div className="flex justify-end border-t px-2 py-1">
        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => copyToClipboard(update.command)}>
          {isCopied ? t('connect.cliUpdateCopied') : t('connect.cliUpdateCopy')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The upgrade commands for the agent CLIs behind on this device. The card only
 * has room for a count, so this is where the full commands and their copy
 * buttons live — the upgrade itself runs on that machine, never from here.
 */
export function CliUpdatesDialog({
  updates,
  open,
  onOpenChange,
}: {
  updates: CliUpdate[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('connect.cliUpdateTitle')}</DialogTitle>
          <DialogDescription>{t('connect.cliUpdateHint')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {updates.map((update) => <CommandBlock key={update.type} update={update} />)}
        </div>
      </DialogContent>
    </Dialog>
  );
}
