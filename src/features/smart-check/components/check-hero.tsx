import { CheckIcon, ClockIcon, MapIcon, RouteIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import { useSiteHero } from '@/components/layout/site-hero';
import type { MapMarkerItem, MapOverlay } from '@/components/map/map-canvas';
import { Stepper } from '@/components/navigation/stepper';
import { AddressPin } from '@/components/report/address-pin';
import { ReportMap } from '@/components/report/report-map';
import { boundsAround, ringAround } from '@/components/report/report-map.utils';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPrice } from '@/i18n/format';
import { COVERED_CITIES } from '@/lib/geocoding/address-match';
import { CHECK_STEPS, type CheckStep } from '../smart-check.schemas';

const INCLUDES = [
  'score',
  'transit',
  'fifteen',
  'green',
  'environment',
  'market',
  'share',
] as const;

const HERO_CITY = COVERED_CITIES[1];
const HERO_MAP_RADIUS_M = 625;
const HERO_RING_RADIUS_M = 500;

type CheckHeroProps = {
  step: CheckStep;
  priceRon: number | null;
};

export function CheckHero({ step, priceRon }: CheckHeroProps) {
  const { t, i18n } = useTranslation('smartCheck');
  const titleId = useId();
  const isFirstStep = step === 'address';
  useSiteHero(isFirstStep ? 'smartcheck' : null);
  const price = priceRon === null ? null : formatPrice(priceRon, 'RON', i18n.resolvedLanguage);
  const stepperList = (
    <Stepper
      label={t('check.steps.label')}
      steps={CHECK_STEPS.map((key) => t(`check.steps.${key}`))}
      current={CHECK_STEPS.indexOf(step)}
      tone="smartcheck"
    />
  );

  if (!isFirstStep) {
    return (
      <div className="page-wrap pt-4 sm:pt-6">
        <div className="flex flex-col gap-4 rounded-photo border border-card bg-card px-5 py-4 shadow-card-soft sm:gap-5 sm:px-6 sm:py-5">
          <div className="flex items-center gap-3 border-b border-border-subtle pb-4 sm:gap-4 sm:pb-5">
            <BrandMark product="smartcheck" size={40} className="sm:size-12" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Logo product="smartcheck" size="xs" hasMark={false} />
              <h1 className="text-title-2xs leading-tight font-extrabold tracking-[-0.025em] text-balance sm:text-h3">
                {t('check.hero.title')}
              </h1>
            </div>
            {price === null ? null : (
              <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                <strong className="text-[22px] leading-none font-extrabold tracking-[-0.03em] text-info-ink tabular-nums sm:text-[26px]">
                  {price}
                </strong>
                <span className="text-caption text-muted-foreground max-sm:sr-only">
                  {t('check.hero.priceNote')}
                </span>
              </span>
            )}
          </div>
          {stepperList}
        </div>
      </div>
    );
  }

  return (
    <>
      <section aria-labelledby={titleId} className="bg-info text-info-foreground">
        <div className="page-wrap grid items-center gap-9 pt-5 pb-10 w560:pt-12 w560:pb-18 w1080:grid-cols-[minmax(0,1fr)_minmax(0,560px)] w1080:gap-14">
          <div className="flex min-w-0 flex-col gap-7 w560:gap-9">
            <div className="flex flex-col gap-4">
              <p className="text-caption font-bold tracking-label text-cta uppercase">
                {t('check.hero.eyebrow')}
              </p>
              <h1
                id={titleId}
                className="text-[clamp(34px,4vw,52px)] leading-[1.06] font-extrabold tracking-[-0.034em] text-balance"
              >
                {t('check.hero.title')}
              </h1>
              <p className="max-w-[32em] text-lead-sm text-on-info-soft w560:text-lead w560:leading-copy">
                {t('check.hero.text')}
              </p>
            </div>
            <ul
              aria-label={t('check.hero.includesLabel')}
              className="grid max-w-150 gap-x-8 gap-y-3.5 w560:grid-cols-2"
            >
              {INCLUDES.map((item) => (
                <HeroFact key={item}>{t(`check.hero.includes.${item}`)}</HeroFact>
              ))}
            </ul>
            <div className="flex max-w-150 flex-col gap-2.5 border-t border-info-foreground/16 pt-5">
              <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-small font-semibold text-on-info-soft">
                <span className="inline-flex items-center gap-2">
                  <ClockIcon aria-hidden className="size-4 shrink-0 text-cta" />
                  {t('check.hero.duration')}
                </span>
                <span className="inline-flex items-center gap-2">
                  <MapIcon aria-hidden className="size-4 shrink-0 text-cta" />
                  {t('check.hero.coverage', { count: COVERED_CITIES.length })}
                </span>
              </p>
              <p className="text-caption text-on-info-soft">{t('check.hero.note')}</p>
            </div>
          </div>
          <HeroMap price={price} />
        </div>
      </section>
      <div className="page-wrap pt-5 sm:pt-7">
        <div className="rounded-photo border border-card bg-card px-5 py-4 shadow-card-soft sm:px-8 sm:py-6">
          {stepperList}
        </div>
      </div>
    </>
  );
}

type HeroMapProps = {
  price: string | null;
};

function HeroMap({ price }: HeroMapProps) {
  const { t } = useTranslation('smartCheck');
  const center = HERO_CITY.center;
  const overlays: MapOverlay[] = [
    {
      id: 'check-hero-ring',
      kind: 'line',
      colorToken: '--info',
      width: 2,
      isVisible: true,
      data: ringAround(center, HERO_RING_RADIUS_M),
    },
  ];
  const markers: MapMarkerItem[] = [
    {
      id: 'check-hero-pin',
      position: center,
      anchor: 'bottom',
      node: <AddressPin label={t('check.address.pinLabel')} />,
    },
  ];

  return (
    <div className="relative min-w-0">
      <div className="relative h-75 overflow-hidden rounded-2xl shadow-booking-photo w560:h-110 w560:rounded-photo">
        <ReportMap
          label={t('check.hero.mapLabel', { city: HERO_CITY.name })}
          errorLabel={t('check.address.mapError')}
          center={center}
          zoom={15}
          bounds={boundsAround(center, HERO_MAP_RADIUS_M)}
          boundsPadding={0}
          overlays={overlays}
          markers={markers}
        />
        <p className="absolute top-3 left-3 z-3 inline-flex items-center gap-1.5 rounded-thumb bg-card/94 px-2.75 py-1.75 text-[12.5px] font-bold text-info-ink shadow-report-label w560:top-auto w560:bottom-3.5 w560:left-3.5">
          <RouteIcon aria-hidden className="size-3.5" />
          {t('check.hero.mapCaption')}
        </p>
      </div>
      <div className="relative z-3 mx-3 -mt-11.5 flex items-center gap-3 rounded-[18px] bg-card py-3 pr-3.5 pl-3 text-foreground shadow-float w560:absolute w560:top-16.5 w560:-left-2.5 w560:m-0 w560:max-w-82.5 w560:gap-4 w560:py-4 w560:pr-5.5 w560:pl-4 w1080:-left-9">
        <BrandMark product="smartcheck" size={52} />
        <div className="flex flex-col gap-0.75">
          <p className="text-meta font-extrabold tracking-label text-info-ink uppercase">
            {t('check.hero.priceLabel')}
          </p>
          {price === null ? (
            <Skeleton className="h-7 w-20" />
          ) : (
            <strong className="text-h3 leading-[1.1] font-extrabold tracking-[-0.02em] tabular-nums w560:text-[28px]">
              {price}
            </strong>
          )}
          <small className="text-caption leading-[1.4] text-muted-foreground">
            {t('check.hero.priceNote')}
          </small>
        </div>
      </div>
    </div>
  );
}

type HeroFactProps = {
  children: ReactNode;
};

function HeroFact({ children }: HeroFactProps) {
  return (
    <li className="flex items-start gap-3 text-body font-semibold text-info-foreground">
      <span
        aria-hidden
        className="mt-0.5 grid size-5.5 shrink-0 place-items-center rounded-full bg-cta text-brand"
      >
        <CheckIcon className="size-3.5" strokeWidth={3} />
      </span>
      {children}
    </li>
  );
}
