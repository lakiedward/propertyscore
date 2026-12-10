import { cva } from 'class-variance-authority';
import { BOOKING_TARGET } from '../home.constants';
import {
  Building2Icon,
  CameraIcon,
  DoorOpenIcon,
  FileTextIcon,
  HouseIcon,
  PlugZapIcon,
  SunIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatNumber, formatPrice } from '@/i18n/format';
import { cn, oneOf } from '@/lib/utils';
import { useBrandNames } from '../hooks/use-brand-names';
import { stepAlignVariants } from '../step-align';
import { CriteriaExplorer } from './criteria-explorer';
import { ProductIntro, productIntroChipClassName } from './product-intro';
import { ProductPriceBox } from './product-price-box';
import { SectionTitle } from './section-title';

const PHYSICAL_CHIPS = [
  { key: 'building', icon: Building2Icon },
  { key: 'apartment', icon: DoorOpenIcon },
  { key: 'systems', icon: PlugZapIcon },
  { key: 'comfort', icon: SunIcon },
  { key: 'risks', icon: TriangleAlertIcon },
] as const;

const JOURNEY_STAGES = [
  { id: 'start', icon: HouseIcon, align: 'start' },
  { id: 'visit', icon: CameraIcon, align: 'center' },
  { id: 'result', icon: FileTextIcon, align: 'end' },
] as const;

const JOURNEY_STEP_CLASS_NAME =
  'relative grid grid-cols-[78px_minmax(0,1fr)] gap-x-2.5 pr-4.5 w820:flex w820:flex-col w820:pr-0 w820:before:hidden [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-18.5 [&:not(:last-child)]:before:-bottom-12 [&:not(:last-child)]:before:left-9 [&:not(:last-child)]:before:w-0.5 [&:not(:last-child)]:before:bg-category-transport-fill';

const journeyMarkerVariants = cva(
  'relative row-span-2 grid size-18.5 place-items-center rounded-full border-7 border-card w820:mb-5 w820:size-24.5 w820:border-10',
  {
    variants: {
      stage: {
        start: 'bg-category-transport-fill text-category-transport-strong',
        visit: 'bg-category-health-fill text-category-health-strong',
        result: 'bg-primary text-cta',
      },
    },
  },
);

const ROLES = ['buyer', 'seller'] as const;
type Role = (typeof ROLES)[number];

const chipClassName = cn(productIntroChipClassName, 'bg-surface-leaf text-brand');

export function PhysicalSection() {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const [role, setRole] = useState<Role>('buyer');
  const price = formatPrice(SERVICE_PRICES.physical.amount, SERVICE_PRICES.physical.currency);

  return (
    <section
      id={HOME_SECTION.physical}
      aria-labelledby="physical-title"
      className="overflow-x-clip bg-card py-16 w820:pt-19 w820:pb-20.5"
    >
      <div className="page-wrap">
        <ProductIntro
          product="physical"
          className="mb-8.75"
          title={
            <SectionTitle
              id="physical-title"
              size="physical"
              className="max-w-155 text-foreground"
              accentClassName="text-category-green"
              lead={t('physical.titleLead')}
              accent={t('physical.titleAccent')}
            />
          }
          chipsLabel={t('physical.chipsLabel')}
          chipColumns="six"
          chips={
            <>
              {PHYSICAL_CHIPS.map((chip) => {
                const Icon = chip.icon;
                return (
                  <li
                    key={chip.key}
                    className={cn(
                      chipClassName,
                      chip.key === 'risks' ? 'col-span-2' : 'col-span-3',
                    )}
                  >
                    <Icon aria-hidden className="size-4.5 text-category-green" />
                    {t(`chapters.${chip.key}`)}
                  </li>
                );
              })}
              <li className={cn(chipClassName, 'col-span-4')}>
                <CameraIcon aria-hidden className="size-4.5 text-category-green" />
                {t('physical.mediaChip')}
              </li>
            </>
          }
          lead={
            <p className="text-lg leading-copy text-ink-soft w520:text-intro">
              <Trans
                t={t}
                i18nKey="physical.lead"
                components={{ strong: <strong className="font-bold text-brand" /> }}
              />
            </p>
          }
          priceBox={
            <ProductPriceBox
              product="physical"
              label={t('physical.price.label', { price, ...brands })}
              amount={SERVICE_PRICES.physical.amount}
              currency={SERVICE_PRICES.physical.currency}
              footer={
                <span className="flex items-center gap-2">
                  {t('physical.price.include')}
                  <Logo product="smartcheck" tone="inverse" size="inline" />
                </span>
              }
              ctaLabel={t('physical.price.cta')}
              ctaTarget={BOOKING_TARGET}
            />
          }
        />
        <CriteriaExplorer />
        <div className="pt-16 w820:pb-14">
          <div className="mb-9 flex flex-col items-stretch gap-5 w820:mb-9.5 w820:flex-row w820:flex-wrap w820:items-center w820:justify-between w820:gap-4">
            <h3 className="text-center text-[26px] leading-[1.08] font-extrabold tracking-figure text-brand w820:text-left w820:text-[36px]">
              {t('physical.journey.title')}
            </h3>
            <ToggleGroup
              type="single"
              value={role}
              onValueChange={(value) => {
                const next = oneOf(ROLES, value);
                if (next) {
                  setRole(next);
                }
              }}
              aria-label={t('physical.journey.roleLabel')}
              className="w-full gap-1.5 rounded-thumb border border-border bg-surface-highlight p-1.25 w820:w-auto"
            >
              {ROLES.map((option) => (
                <ToggleGroupItem
                  key={option}
                  value={option}
                  className="h-11 flex-1 rounded-note px-4 text-caption font-bold text-brand data-[state=on]:bg-primary data-[state=on]:text-primary-foreground w820:flex-none"
                >
                  {t(`physical.journey.roles.${option}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <ol className="relative grid grid-cols-1 gap-12 w820:grid-cols-3 w820:gap-7.5 w820:before:absolute w820:before:top-12.25 w820:before:right-12.25 w820:before:left-12.25 w820:before:h-0.5 w820:before:bg-category-transport-fill">
            {JOURNEY_STAGES.map((stage, index) => {
              const Icon = stage.icon;
              return (
                <li
                  key={`${role}-${stage.id}`}
                  className={cn(
                    JOURNEY_STEP_CLASS_NAME,
                    stepAlignVariants({ align: stage.align, from: 'w820' }),
                  )}
                >
                  <span aria-hidden="true" className={journeyMarkerVariants({ stage: stage.id })}>
                    <Icon className="size-7 w820:size-8.25" strokeWidth={1.65} />
                    <small className="absolute top-0 -right-0.5 grid size-6.25 place-items-center rounded-full border-2 border-card bg-primary text-micro font-[790] text-on-inverse">
                      {formatNumber(index + 1, { minimumIntegerDigits: 2 })}
                    </small>
                  </span>
                  <h4 className="my-1.25 flex items-end text-title-xs leading-[1.08] font-[710] tracking-title text-foreground w820:mt-0 w820:mb-2.5 w820:min-h-16.75 w820:text-[29px]">
                    {t(`physical.journey.steps.${role}.${stage.id}.title`)}
                  </h4>
                  <p className="max-w-copy text-caption text-muted-foreground w820:text-small">
                    {t(`physical.journey.steps.${role}.${stage.id}.text`)}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
