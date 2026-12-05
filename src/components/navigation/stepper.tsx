import { cva } from 'class-variance-authority';
import { CheckIcon } from 'lucide-react';
import type { WizardTone } from './wizard-tone';

const markVariants = cva(
  'grid size-10 shrink-0 place-items-center rounded-full text-body font-extrabold tabular-nums',
  {
    variants: {
      state: { done: '', current: 'ring-4', upcoming: 'border-2 bg-card' },
      tone: { physical: '', smartcheck: '' },
    },
    compoundVariants: [
      { tone: 'physical', state: 'done', className: 'bg-primary text-primary-foreground' },
      { tone: 'physical', state: 'current', className: 'bg-primary text-cta ring-cta' },
      { tone: 'physical', state: 'upcoming', className: 'border-border-strong text-ink-soft' },
      { tone: 'smartcheck', state: 'done', className: 'bg-info text-info-foreground' },
      {
        tone: 'smartcheck',
        state: 'current',
        className: 'bg-info text-info-foreground ring-info-highlight',
      },
      {
        tone: 'smartcheck',
        state: 'upcoming',
        className: 'border-info-highlight text-info-ink-muted',
      },
    ],
  },
);

const labelVariants = cva('truncate text-body', {
  variants: {
    state: {
      done: 'font-bold max-w760:sr-only',
      current: 'font-extrabold max-w480:sr-only',
      upcoming: 'font-semibold max-w760:sr-only',
    },
    tone: { physical: '', smartcheck: '' },
  },
  compoundVariants: [
    { tone: 'physical', state: ['done', 'current'], className: 'text-brand' },
    { tone: 'physical', state: 'upcoming', className: 'text-ink-soft' },
    { tone: 'smartcheck', state: ['done', 'current'], className: 'text-info-ink' },
    { tone: 'smartcheck', state: 'upcoming', className: 'text-info-ink-muted' },
  ],
});

const lineVariants = cva('h-1 min-w-4 flex-1 rounded-full', {
  variants: {
    state: { done: '', current: '', upcoming: '' },
    tone: { physical: '', smartcheck: '' },
  },
  compoundVariants: [
    { tone: 'physical', state: 'done', className: 'bg-primary' },
    { tone: 'physical', state: ['current', 'upcoming'], className: 'bg-border-strong/40' },
    { tone: 'smartcheck', state: 'done', className: 'bg-info' },
    { tone: 'smartcheck', state: ['current', 'upcoming'], className: 'bg-info-highlight/50' },
  ],
});

type StepState = 'done' | 'current' | 'upcoming';

function stepState(index: number, current: number): StepState {
  if (index < current) {
    return 'done';
  }
  return index === current ? 'current' : 'upcoming';
}

type StepperProps = {
  label: string;
  steps: readonly string[];
  current: number;
  tone?: WizardTone;
};

export function Stepper({ label, steps, current, tone = 'physical' }: StepperProps) {
  return (
    <ol aria-label={label} className="flex items-center gap-3">
      {steps.map((step, index) => {
        const state = stepState(index, current);
        const isLast = index === steps.length - 1;
        return (
          <li
            key={step}
            aria-current={state === 'current' ? 'step' : undefined}
            className="flex min-w-0 flex-1 items-center gap-3 last:flex-none"
          >
            <span aria-hidden className={markVariants({ state, tone })}>
              {state === 'done' ? <CheckIcon className="size-5" strokeWidth={3} /> : index + 1}
            </span>
            <span className={labelVariants({ state, tone })}>{step}</span>
            {isLast ? null : <span aria-hidden className={lineVariants({ state, tone })} />}
          </li>
        );
      })}
    </ol>
  );
}
