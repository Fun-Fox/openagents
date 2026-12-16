'use client';

import { Fragment, useId, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { ChevronDown, Terminal } from 'lucide-react';
import type { DeviceSetupMethod } from '@/components/layout/layout-context';
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

// Self-hosted deployments connect through the CLI: the desktop app hardcodes
// the hosted endpoint, so offering it here would only send people down a dead
// end. Re-add the `desktop` card if that changes upstream.
//
// "From your agent" (`agent`) is hidden too: pairing a third-party coding agent
// assumes it can reach the npm registry and the public hub, which an offline
// team install cannot. The flow still exists server-side (Yumi can mint an
// agent-method code); it just is not offered as a button here. To bring the
// card back, re-add the entry below.
const METHODS = [
  { id: 'terminal', icon: Terminal, label: 'onboarding.terminalServer', hint: 'onboarding.commandLineTarget', platforms: [{ icon: 'windows', label: 'Windows' }, { icon: 'apple', label: 'macOS' }, { icon: 'linux', label: 'Linux' }] },
] as const;

/** Setup methods that are intentionally not offered in the UI. */
export const HIDDEN_SETUP_METHODS: readonly DeviceSetupMethod[] = ['desktop', 'agent'];

/**
 * How the computer gets connected, as choice cards: the whole card picks it.
 * The picked card opens onto `details`, its steps, so what to do next sits
 * right under the choice instead of in a separate block below the list.
 * Clicking the picked card again folds them; whether they are open belongs to
 * the caller, which also reopens them when a method is requested from outside.
 */
export function OnboardingSetupMethod({ value, onChange, details, detailsOpen = true, onToggleDetails }: {
  value: DeviceSetupMethod;
  onChange: (method: DeviceSetupMethod) => void;
  details?: ReactNode;
  detailsOpen?: boolean;
  onToggleDetails?: () => void;
}) {
  const t = useT();
  // Per instance: a cached, hidden panel keeps its own cards mounted, and a
  // label's htmlFor reaches the first matching id in the document.
  const base = useId();
  // The radio does not report a click on the value it already holds, so the
  // card listens itself. The label also forwards each click to its radio,
  // which bubbles back here; that second one is skipped so a click toggles once.
  const toggleOnClick = (id: DeviceSetupMethod, event: MouseEvent) => {
    if (id !== value || (event.target as HTMLElement).closest('[data-slot="radio-group-item"]')) return;
    onToggleDetails?.();
  };
  // The same from the keyboard: Space or Enter on the picked radio.
  const toggleOnKey = (id: DeviceSetupMethod, event: KeyboardEvent) => {
    if (id !== value || (event.key !== ' ' && event.key !== 'Enter')) return;
    event.preventDefault();
    onToggleDetails?.();
  };
  return (
    <RadioGroup className="mt-5" aria-label={t('onboarding.setupMethod')} value={value} onValueChange={(next) => onChange(next as DeviceSetupMethod)}>
      {METHODS.map(({ id, icon: Icon, label, hint, platforms }) => {
        const open = id === value && detailsOpen && !!details;
        return (
          <Fragment key={id}>
            <FieldLabel htmlFor={`${base}-${id}`} className={cn(open && 'rounded-b-none')} onClick={(event) => toggleOnClick(id, event)}>
              <Field orientation="horizontal">
                <Icon className="size-5 shrink-0 text-muted-foreground" />
                <FieldContent>
                  <FieldTitle>{t(label)}</FieldTitle>
                  <FieldDescription>{t(hint)}</FieldDescription>
                </FieldContent>
                <span className="hidden shrink-0 items-center gap-2.5 sm:flex" aria-hidden="true">
                  {platforms.map((platform) => (
                    <img key={platform.icon} src={platform.icon.startsWith('agents/') ? `/icons/${platform.icon}.svg` : `/icons/platforms/${platform.icon}.svg`}
                      alt="" title={platform.label} width={14} height={14}
                      className="size-3.5 object-contain opacity-60 dark:invert" />
                  ))}
                </span>
                {/* A chevron rather than a radio dot: picking a card opens its steps,
                    and clicking it again folds them, which a dot does not suggest.
                    The radio stays for keyboard and screen readers; the card shows
                    its focus ring. */}
                {/* Radix's radio drops an onKeyDown passed to it, so the key is caught as it bubbles. */}
                <span className="sr-only" onKeyDown={(event) => toggleOnKey(id, event)}>
                  <RadioGroupItem value={id} id={`${base}-${id}`} data-testid={`setup-method-${id}`} />
                </span>
                <ChevronDown aria-hidden="true"
                  className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', open && 'rotate-180 text-foreground')} />
              </Field>
            </FieldLabel>
            {open && (
              // Joined to the picked card: same border, no gap, so it reads as that card opened up.
              <div data-testid={`setup-details-${id}`}
                className="-mt-2 rounded-b-lg border border-t-0 border-primary/30 p-4 animate-in fade-in-0 slide-in-from-top-1 duration-200 dark:border-primary/20 sm:p-5">
                {details}
              </div>
            )}
          </Fragment>
        );
      })}
    </RadioGroup>
  );
}
