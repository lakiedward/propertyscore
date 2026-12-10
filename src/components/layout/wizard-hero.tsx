import { cva } from 'class-variance-authority';
import { CheckIcon, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import type { WizardTone } from '@/components/navigation/wizard-tone';
import { Skeleton } from '@/components/ui/skeleton';

type WizardHeroItem = {
  key: string;
  text: string;
};

export type WizardHeroFact = WizardHeroItem & {
  icon: LucideIcon;
};

const sectionVariants = cva('', {
  variants: {
    tone: {
      physical: 'bg-trust-physical text-on-inverse',
      smartcheck: 'bg-info text-info-foreground',
    },
  },
});

const softTextVariants = cva('', {
  variants: {
    tone: { physical: 'text-on-inverse-muted', smartcheck: 'text-on-info-soft' },
  },
});

const metaVariants = cva(
  'flex max-w-150 flex-col items-center gap-2.5 border-t pt-5 text-center w560:items-start w560:text-left',
  {
    variants: {
      tone: { physical: 'border-on-inverse/16', smartcheck: 'border-info-foreground/16' },
    },
  },
);

const priceLabelVariants = cva('text-meta font-extrabold tracking-label uppercase', {
  variants: {
    tone: { physical: 'text-brand', smartcheck: 'text-info-ink' },
  },
});

type WizardHeroProps = {
  tone: WizardTone;
  title: string;
  text: string;
  includesLabel: string;
  includes: readonly WizardHeroItem[];
  facts: readonly WizardHeroFact[];
  note?: string;
  media: ReactNode;
  priceLabel: string;
  price: string | null;
  priceNote: string;
  stepper: ReactNode;
};

export function WizardHero({
  tone,
  title,
  text,
  includesLabel,
  includes,
  facts,
  note,
  media,
  priceLabel,
  price,
  priceNote,
  stepper,
}: WizardHeroProps) {
  const titleId = useId();

  return (
    <>
      <section aria-labelledby={titleId} className={sectionVariants({ tone })}>
        <div className="page-wrap grid items-center gap-9 pt-10 pb-16 w820:pt-12 w820:pb-18 w1080:grid-cols-[minmax(0,1fr)_minmax(0,560px)] w1080:gap-14">
          <div className="flex min-w-0 flex-col gap-7 w560:gap-9">
            <div className="flex flex-col items-center gap-4 text-center w560:items-start w560:text-left">
              <Logo product={tone} tone="inverse" />
              <h1 id={titleId} className="text-hero-title font-extrabold text-balance">
                {title}
              </h1>
              <p
                className={softTextVariants({
                  tone,
                  className: 'max-w-[32em] text-body w820:text-lead w820:leading-copy',
                })}
              >
                {text}
              </p>
            </div>
            <ul
              aria-label={includesLabel}
              className="hidden max-w-150 gap-x-8 gap-y-3.5 w560:grid-cols-2 w820:grid"
            >
              {includes.map((item) => (
                <li key={item.key} className="flex items-start gap-3 text-body font-semibold">
                  <span
                    aria-hidden
                    className="mt-0.5 grid size-5.5 shrink-0 place-items-center rounded-full bg-cta text-brand"
                  >
                    <CheckIcon className="size-3.5" strokeWidth={3} />
                  </span>
                  {item.text}
                </li>
              ))}
            </ul>
            <div className={metaVariants({ tone })}>
              <p
                className={softTextVariants({
                  tone,
                  className:
                    'flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-small font-semibold w560:justify-start',
                })}
              >
                {facts.map(({ key, icon: Icon, text: factText }) => (
                  <span key={key} className="inline-flex items-center gap-2">
                    <Icon aria-hidden className="size-4 shrink-0 text-cta" />
                    {factText}
                  </span>
                ))}
              </p>
              {note ? (
                <p
                  className={softTextVariants({
                    tone,
                    className: 'hidden text-caption w820:block',
                  })}
                >
                  {note}
                </p>
              ) : null}
            </div>
          </div>
          <div className="relative min-w-0">
            <div className="relative h-75 overflow-hidden rounded-2xl shadow-booking-photo w560:h-110 w560:rounded-photo">
              {media}
            </div>
            <div className="relative z-3 mx-3 -mt-11.5 flex items-center gap-3 rounded-status bg-card py-3 pr-3.5 pl-3 text-foreground shadow-float w560:absolute w560:top-16.5 w560:-left-2.5 w560:m-0 w560:max-w-82.5 w560:gap-4 w560:py-4 w560:pr-5.5 w560:pl-4 w1080:-left-9">
              <BrandMark product={tone} size={52} />
              <div className="flex flex-col gap-0.75">
                <p className={priceLabelVariants({ tone })}>{priceLabel}</p>
                {price === null ? (
                  <Skeleton className="h-7 w-20" />
                ) : (
                  <strong className="text-h3 leading-[1.1] font-extrabold tracking-[-0.02em] tabular-nums w560:text-title-sm">
                    {price}
                  </strong>
                )}
                <small className="text-caption leading-[1.4] text-muted-foreground">
                  {priceNote}
                </small>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div className="page-wrap pt-16 w820:pt-7">
        <div className="rounded-photo border border-card bg-card px-5 py-4 shadow-card-soft sm:px-8 sm:py-6">
          {stepper}
        </div>
      </div>
    </>
  );
}
