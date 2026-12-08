import {
  CalendarDaysIcon,
  CameraIcon,
  CheckIcon,
  CoinsIcon,
  DoorOpenIcon,
  LayersIcon,
  Rotate3dIcon,
  RulerIcon,
  ScanIcon,
  type LucideIcon,
} from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { PillLink } from '@/components/navigation/pill-link';
import { TextLink } from '@/components/navigation/text-link';
import { SplitPrice } from '@/components/property/split-price';
import { ProductChip } from '@/components/trust/product-chip';
import { SERVICE_PRICES } from '@/config/pricing';
import { cn } from '@/lib/utils';
import { formatDate, formatNumber, formatPrice } from '@/i18n/format';
import livingSmallImage from '@/assets/home/hero-living-800.webp';
import livingImage from '@/assets/home/hero-living.webp';
import { SAMPLE_REPORT } from '../data/sample-report';
import { useBrandNames } from '../hooks/use-brand-names';

const SAMPLE_FACTS = [
  { key: 'area', icon: RulerIcon },
  { key: 'rooms', icon: DoorOpenIcon },
  { key: 'floor', icon: LayersIcon },
  { key: 'year', icon: CalendarDaysIcon },
] as const;

const STEPS = ['inspect', 'prepare', 'publish'] as const;

type IncludeVisual = { icon: LucideIcon } | { product: 'physical' | 'smartcheck' };

const INCLUDES = [
  { key: 'photos', visual: { icon: CameraIcon } },
  { key: 'plan', visual: { icon: ScanIcon } },
  { key: 'tour', visual: { icon: Rotate3dIcon } },
  { key: 'report', visual: { product: 'physical' } },
  { key: 'scores', visual: { product: 'smartcheck' } },
  { key: 'prices', visual: { icon: CoinsIcon } },
] as const satisfies readonly { key: string; visual: IncludeVisual }[];

export function ListingBenefit() {
  const { t } = useTranslation(['home', 'common']);
  const brands = useBrandNames();
  const price = formatPrice(SERVICE_PRICES.physical.amount, SERVICE_PRICES.physical.currency);
  const verifiedDate = formatDate(SAMPLE_REPORT.verifiedAt, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <article
      id={HOME_SECTION.listingIncluded}
      aria-labelledby="listing-included-title"
      className="mt-14 grid grid-cols-1 items-center gap-14 text-brand w520:gap-12 w960:grid-cols-[0.9fr_1.1fr] w960:gap-18 sm:rounded-2xl sm:bg-primary sm:p-12 sm:text-on-inverse"
    >
      <div className="overflow-hidden rounded-xl bg-card text-brand shadow-sample w960:-rotate-1">
        <div className="relative aspect-[1.56] w-full">
          <img
            src={livingSmallImage}
            srcSet={`${livingSmallImage} 800w, ${livingImage} 1672w`}
            sizes="(min-width: 961px) 40vw, 100vw"
            alt=""
            width={1672}
            height={941}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
          <span className="absolute top-3.5 right-2 left-2 flex justify-center gap-1.5 sm:top-2.5 sm:right-2.5 sm:left-2.5 sm:flex-wrap sm:justify-start">
            <ProductChip
              product="physical"
              valueClassName="hidden sm:inline"
              value={verifiedDate}
              label={t('deliverables.listing.cardBadge', { date: verifiedDate, ...brands })}
            />
            <ProductChip
              product="smartcheck"
              value={formatNumber(SAMPLE_REPORT.overallScore)}
              label={t('smartCheck.report.scoreLabel', { score: SAMPLE_REPORT.overallScore })}
            />
          </span>
        </div>
        <div className="flex flex-col gap-1 px-4 pt-4 pb-4.5 sm:gap-1.5 sm:px-5 sm:pt-4.5 sm:pb-5">
          <SplitPrice
            amount={SAMPLE_REPORT.price}
            currency={SAMPLE_REPORT.currency}
            className="text-price-box text-foreground"
            currencyClassName="text-price-box"
          />
          <p className="text-title-3xs font-extrabold sm:text-xl">
            {t('deliverables.listing.cardTitle')}
          </p>
          <p className="text-body text-muted-foreground">{t('deliverables.listing.cardArea')}</p>
          <ul className="mt-2.5 grid grid-cols-2 gap-2 sm:mt-2 sm:flex sm:flex-wrap">
            {SAMPLE_FACTS.map((fact) => {
              const Icon = fact.icon;
              return (
                <li
                  key={fact.key}
                  className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-surface-subtle-warm px-3 py-1.5 text-small font-bold"
                >
                  <Icon aria-hidden className="size-3.5 text-muted-foreground" />
                  {t(`deliverables.listing.cardFacts.${fact.key}`)}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="flex flex-col gap-5">
        <h3
          id="listing-included-title"
          className="text-center text-[clamp(28px,3vw,44px)] leading-[1.08] font-extrabold tracking-figure text-balance text-brand sm:text-left sm:text-on-inverse"
        >
          <Trans
            t={t}
            i18nKey="deliverables.listing.title"
            components={{ accent: <span className="marker-cta sm:bg-none sm:text-cta" /> }}
          />
        </h3>
        <p className="max-w-copy text-lead-sm text-ink-soft sm:text-on-inverse-soft">
          {t('deliverables.listing.text')}
        </p>
        <ol className="grid grid-cols-1 divide-y divide-border-subtle overflow-hidden rounded-xl bg-card shadow-card-soft sm:grid-cols-3 sm:gap-3 sm:divide-y-0 sm:overflow-visible sm:rounded-none sm:bg-transparent sm:shadow-none">
          {STEPS.map((step, index) => (
            <li
              key={step}
              className="grid grid-cols-[1.5rem_1fr] items-start gap-x-3.5 gap-y-0.5 px-4 py-3.5 sm:flex sm:flex-col sm:gap-1 sm:rounded-lg sm:bg-on-inverse/7 sm:p-3.5"
            >
              <span className="row-span-2 grid size-6 place-items-center rounded-full bg-cta text-meta font-extrabold text-brand">
                {formatNumber(index + 1)}
              </span>
              <strong className="pt-0.5 text-label font-extrabold sm:mt-1.5 sm:pt-0">
                {t(`deliverables.listing.steps.${step}.title`)}
              </strong>
              {step === 'inspect' ? (
                <ProductChip
                  product="physical"
                  value={price}
                  label={t('deliverables.listing.stepProduct', { price, ...brands })}
                  className="mt-1 justify-self-start sm:self-start"
                />
              ) : (
                <span className="text-meta text-ink-faint sm:text-on-inverse-faint">
                  {t(`deliverables.listing.steps.${step}.text`)}
                </span>
              )}
            </li>
          ))}
        </ol>
        <div>
          <p className="text-center text-small font-extrabold sm:text-left">
            {t('deliverables.listing.includesTitle')}
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-x-6 sm:gap-y-2.5">
            {INCLUDES.map((item) => (
              <li
                key={item.key}
                className={cn(
                  'flex items-center justify-center gap-2.5 rounded-lg bg-card p-3 text-small font-semibold text-ink-strong shadow-card-soft sm:justify-start sm:gap-2 sm:rounded-none sm:bg-transparent sm:p-0 sm:text-label sm:font-normal sm:text-on-inverse-bright sm:shadow-none',
                  'product' in item.visual && 'order-first sm:order-none',
                )}
              >
                <IncludeTile visual={item.visual} />
                <CheckIcon
                  aria-hidden
                  className="hidden size-4 shrink-0 text-cta sm:block"
                  strokeWidth={3}
                />
                {'product' in item.visual ? (
                  <span className="sr-only sm:not-sr-only">
                    {t(`deliverables.listing.includes.${item.key}`, brands)}
                  </span>
                ) : (
                  t(`deliverables.listing.includes.${item.key}`, brands)
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-1 flex flex-col items-center gap-3.5 sm:flex-row sm:flex-wrap sm:gap-x-6">
          <PillLink to="/" hash={HOME_SECTION.pricing} tone="cta">
            {t('deliverables.listing.cta', { price })}
          </PillLink>
          <TextLink
            to="/"
            hash={HOME_SECTION.listings}
            tone="inverse"
            className="text-brand focus-visible:ring-ring focus-visible:ring-offset-surface-alt sm:text-on-inverse sm:focus-visible:ring-focus-inverse sm:focus-visible:ring-offset-surface-inverse"
          >
            {t('deliverables.listing.link')}
          </TextLink>
        </div>
      </div>
    </article>
  );
}

type IncludeTileProps = {
  visual: IncludeVisual;
};

function IncludeTile({ visual }: IncludeTileProps) {
  if ('product' in visual) {
    return (
      <span className="flex h-8 items-center sm:hidden">
        <Logo product={visual.product} size="xs" isDecorative />
      </span>
    );
  }
  const Icon = visual.icon;
  return (
    <span className="grid size-8 place-items-center rounded-icon bg-surface-alt text-brand sm:hidden">
      <Icon aria-hidden className="size-4.5" />
    </span>
  );
}
