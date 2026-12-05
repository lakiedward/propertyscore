import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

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

type WizardTone = 'physical' | 'smartcheck';

const TONE = {
  physical: { done: 'bg-primary text-cta', back: 'ghost', next: 'default' },
  smartcheck: { done: 'bg-info text-info-foreground', back: 'ghostInfo', next: 'info' },
} as const satisfies Record<
  WizardTone,
  {
    done: string;
    back: 'ghost' | 'ghostInfo';
    next: 'default' | 'info';
  }
>;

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
  const colors = TONE[tone];

  return (
    <section
      aria-label={label}
      className="bottom-3 z-5 flex flex-wrap items-center gap-x-6 gap-y-3.5 rounded-photo border border-card bg-card px-3.5 py-3.5 shadow-booking-bar sm:px-5 md:sticky"
    >
      {items ? (
        <ol
          aria-label={listLabel}
          className="grid min-w-0 flex-[1_1_520px] gap-x-5 gap-y-2.5 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]"
        >
          {items.map(({ key, icon: Icon, label: itemLabel, value, isDone }) => (
            <li key={key} className="flex min-w-0 items-center gap-2.5">
              <span
                className={cn(
                  'grid size-8.5 shrink-0 place-items-center rounded-full',
                  isDone ? colors.done : 'bg-surface-alt text-muted-foreground',
                )}
              >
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
        <span className="flex-[1_1_200px] text-small text-muted-foreground">{nextHint}</span>
      ) : null}
      <div className="ml-auto flex flex-[1_1_100%] items-center justify-end gap-2.5 sm:flex-none">
        {onBack ? (
          <Button type="button" variant={colors.back} onClick={onBack}>
            <ArrowLeftIcon aria-hidden />
            {backLabel}
          </Button>
        ) : null}
        {next ? (
          <div className="flex flex-col items-end gap-1">
            {next.kind === 'submit' ? (
              <Button key="submit" type="submit" form={next.formId} size="lg" variant={colors.next}>
                {next.label}
                <ArrowRightIcon aria-hidden />
              </Button>
            ) : (
              <Button
                key="click"
                type="button"
                size="lg"
                variant={colors.next}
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
