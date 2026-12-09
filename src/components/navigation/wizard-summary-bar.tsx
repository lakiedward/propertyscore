import { cva } from 'class-variance-authority';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { WizardTone } from './wizard-tone';

export type WizardSummaryItem = {
  key: string;
  icon: LucideIcon;
  label: string;
  value: string;
  isDone: boolean;
};

export type WizardNextAction =
  | { kind: 'submit'; formId: string; label: string }
  | { kind: 'click'; label: string; onClick: () => void; isDisabled: boolean; blockedHint: string };

const BUTTON_VARIANTS = {
  physical: { back: 'ghost', next: 'default' },
  smartcheck: { back: 'ghostInfo', next: 'info' },
} as const satisfies Record<WizardTone, { back: 'ghost' | 'ghostInfo'; next: 'default' | 'info' }>;

const NEXT_BUTTON_CLASS =
  'h-auto min-h-13 w-full max-w-full py-2 text-center whitespace-normal w820:w-auto';

const itemIconVariants = cva('grid size-8.5 shrink-0 place-items-center rounded-full', {
  variants: {
    tone: { physical: '', smartcheck: '' },
    isDone: { true: '', false: 'bg-surface-alt text-muted-foreground' },
  },
  compoundVariants: [
    { tone: 'physical', isDone: true, className: 'bg-primary text-cta' },
    { tone: 'smartcheck', isDone: true, className: 'bg-info text-info-foreground' },
  ],
});

type WizardSummaryBarProps = {
  tone?: WizardTone;
  label: string;
  listLabel: string;
  backLabel: string;
  items: readonly WizardSummaryItem[] | null;
  nextHint: string | null;
  next: WizardNextAction | null;
  onBack: (() => void) | null;
};

export function WizardSummaryBar({
  tone = 'physical',
  label,
  listLabel,
  backLabel,
  items,
  nextHint,
  next,
  onBack,
}: WizardSummaryBarProps) {
  const isDisabled = next?.kind === 'click' && next.isDisabled;
  const buttons = BUTTON_VARIANTS[tone];

  return (
    <section
      aria-label={label}
      className="bottom-3 z-5 flex flex-wrap items-center gap-x-6 gap-y-5 rounded-photo border border-card bg-card px-3.5 py-5 shadow-booking-bar sm:gap-y-3.5 sm:px-5 sm:py-3.5 md:sticky"
    >
      {items ? (
        <ol
          aria-label={listLabel}
          className="grid min-w-0 flex-[1_1_520px] gap-x-5 gap-y-4 py-1 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-y-2.5 sm:py-0"
        >
          {items.map(({ key, icon: Icon, label: itemLabel, value, isDone }) => (
            <li key={key} className="flex min-w-0 items-center gap-2.5">
              <span className={itemIconVariants({ tone, isDone })}>
                {isDone ? (
                  <CheckIcon aria-hidden className="size-4" />
                ) : (
                  <Icon aria-hidden className="size-4" />
                )}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-meta text-muted-foreground">{itemLabel}</span>
                <strong
                  className={cn(
                    'truncate text-small leading-[1.3] first-letter:uppercase',
                    isDone ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {value}
                </strong>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {nextHint ? (
        <span className="sr-only flex-[1_1_200px] text-small text-muted-foreground w820:not-sr-only w820:block">
          {nextHint}
        </span>
      ) : null}
      <div className="ml-auto flex flex-[1_1_100%] items-center justify-end gap-2.5 w820:flex-none">
        {onBack ? (
          <Button type="button" variant={buttons.back} onClick={onBack}>
            <ArrowLeftIcon aria-hidden />
            {backLabel}
          </Button>
        ) : null}
        {next ? (
          <div className="flex min-w-0 flex-1 flex-col items-stretch gap-1 text-center w820:flex-none w820:items-end">
            {next.kind === 'submit' ? (
              <Button
                key="submit"
                type="submit"
                form={next.formId}
                size="lg"
                variant={buttons.next}
                className={NEXT_BUTTON_CLASS}
              >
                {next.label}
                <ArrowRightIcon aria-hidden />
              </Button>
            ) : (
              <Button
                key="click"
                type="button"
                size="lg"
                variant={buttons.next}
                className={NEXT_BUTTON_CLASS}
                disabled={next.isDisabled}
                onClick={next.onClick}
              >
                {next.label}
                <ArrowRightIcon aria-hidden />
              </Button>
            )}
            {isDisabled ? (
              <span className="text-meta text-muted-foreground">{next.blockedHint}</span>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
