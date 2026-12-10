import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';
import { formatNumber } from '@/i18n/format';

const listVariants = cva(
  'grid grid-cols-1 divide-y divide-border-subtle overflow-hidden rounded-xl bg-card shadow-card-soft',
  {
    variants: {
      tone: {
        light:
          'w820:grid-cols-3 w820:gap-3 w820:divide-y-0 w820:overflow-visible w820:rounded-none w820:bg-transparent w820:shadow-none',
        forest:
          'sm:grid-cols-3 sm:gap-3 sm:divide-y-0 sm:overflow-visible sm:rounded-none sm:bg-transparent sm:shadow-none',
      },
    },
  },
);

const itemVariants = cva(
  'grid grid-cols-[1.5rem_1fr] items-start gap-x-3.5 gap-y-0.5 px-4 py-3.5',
  {
    variants: {
      tone: {
        light:
          'w820:flex w820:flex-col w820:gap-0.75 w820:rounded-lg w820:border w820:border-border-subtle w820:bg-background w820:p-3.5',
        forest: 'sm:items-center sm:gap-x-3 sm:gap-y-1.5 sm:rounded-lg sm:bg-on-inverse/7 sm:p-3.5',
      },
    },
  },
);

const numberVariants = cva(
  'row-span-2 grid size-6 place-items-center rounded-full bg-cta text-meta font-extrabold text-brand',
  {
    variants: {
      tone: {
        light: 'w820:mb-1.5 w820:size-7 w820:bg-primary w820:text-small w820:text-on-inverse',
        forest: 'sm:row-span-1',
      },
    },
  },
);

const titleVariants = cva('pt-0.5 text-label font-extrabold', {
  variants: {
    tone: { light: 'text-brand w820:pt-0', forest: 'sm:pt-0' },
  },
});

const textVariants = cva('text-meta text-ink-faint', {
  variants: {
    tone: {
      light: 'w820:text-muted-foreground',
      forest: 'sm:col-start-2 sm:text-on-inverse-faint',
    },
  },
});

type NumberedStep = {
  key: string;
  title: string;
  text?: string;
  detail?: ReactNode;
};

type NumberedStepsProps = {
  tone: 'light' | 'forest';
  steps: NumberedStep[];
};

export function NumberedSteps({ tone, steps }: NumberedStepsProps) {
  return (
    <ol className={listVariants({ tone })}>
      {steps.map((step, index) => (
        <li key={step.key} className={itemVariants({ tone })}>
          <span className={numberVariants({ tone })}>{formatNumber(index + 1)}</span>
          <strong className={titleVariants({ tone })}>{step.title}</strong>
          {step.detail ?? <span className={textVariants({ tone })}>{step.text}</span>}
        </li>
      ))}
    </ol>
  );
}
