import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import type { WizardTone } from '@/components/navigation/wizard-tone';

const priceVariants = cva(
  'text-[22px] leading-none font-extrabold tracking-[-0.03em] tabular-nums sm:text-[26px]',
  {
    variants: {
      tone: { physical: 'text-brand', smartcheck: 'text-info-ink' },
    },
  },
);

type WizardStepHeaderProps = {
  tone: WizardTone;
  title: string;
  price: string | null;
  priceNote: string;
  stepper: ReactNode;
};

export function WizardStepHeader({
  tone,
  title,
  price,
  priceNote,
  stepper,
}: WizardStepHeaderProps) {
  return (
    <div className="page-wrap pt-10 w820:pt-6">
      <div className="flex flex-col gap-4 rounded-photo border border-card bg-card px-5 py-4 shadow-card-soft sm:gap-5 sm:px-6 sm:py-5">
        <div className="flex items-center gap-3 border-b border-border-subtle pb-4 sm:gap-4 sm:pb-5">
          <BrandMark product={tone} size={40} className="sm:size-12" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Logo product={tone} size="xs" hasMark={false} />
            <h1 className="text-title-2xs leading-tight font-extrabold tracking-[-0.025em] text-balance sm:text-h3">
              {title}
            </h1>
          </div>
          {price === null ? null : (
            <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
              <strong className={priceVariants({ tone })}>{price}</strong>
              <span className="sr-only text-caption text-muted-foreground sm:not-sr-only">
                {priceNote}
              </span>
            </span>
          )}
        </div>
        {stepper}
      </div>
    </div>
  );
}
