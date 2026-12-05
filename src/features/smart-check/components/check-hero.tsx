import { ClockIcon, MapIcon, RouteIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSiteHero } from '@/components/layout/site-hero';
import { WizardHero, type WizardHeroFact } from '@/components/layout/wizard-hero';
import { WizardStepHeader } from '@/components/layout/wizard-step-header';
import type { MapMarkerItem, MapOverlay } from '@/components/map/map-canvas';
import { Stepper } from '@/components/navigation/stepper';
import { AddressPin } from '@/components/report/address-pin';
import { ReportMap } from '@/components/report/report-map';
import { boundsAround, ringAround } from '@/components/report/report-map.utils';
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

const HERO_CITY = COVERED_CITIES.find((city) => city.slug === 'bucuresti') ?? COVERED_CITIES[0];
const HERO_MAP_RADIUS_M = 625;
const HERO_RING_RADIUS_M = 500;

type CheckHeroProps = {
  step: CheckStep;
  priceRon: number | null;
};

export function CheckHero({ step, priceRon }: CheckHeroProps) {
  const { t, i18n } = useTranslation('smartCheck');
  const isFirstStep = step === 'address';
  useSiteHero(isFirstStep ? 'smartcheck' : null);
  const price = priceRon === null ? null : formatPrice(priceRon, 'RON', i18n.resolvedLanguage);
  const stepper = (
    <Stepper
      label={t('check.steps.label')}
      steps={CHECK_STEPS.map((key) => t(`check.steps.${key}`))}
      current={CHECK_STEPS.indexOf(step)}
      tone="smartcheck"
    />
  );

  const facts: WizardHeroFact[] = [
    { key: 'duration', icon: ClockIcon, text: t('check.hero.duration') },
    {
      key: 'coverage',
      icon: MapIcon,
      text: t('check.hero.coverage', { count: COVERED_CITIES.length }),
    },
  ];

  if (!isFirstStep) {
    return (
      <WizardStepHeader
        tone="smartcheck"
        title={t('check.hero.title')}
        price={price}
        priceNote={t('check.hero.priceNote')}
        stepper={stepper}
      />
    );
  }

  return (
    <WizardHero
      tone="smartcheck"
      eyebrow={t('check.hero.eyebrow')}
      title={t('check.hero.title')}
      text={t('check.hero.text')}
      includesLabel={t('check.hero.includesLabel')}
      includes={INCLUDES.map((key) => ({ key, text: t(`check.hero.includes.${key}`) }))}
      facts={facts}
      note={t('check.hero.note')}
      media={<HeroMap />}
      priceLabel={t('check.hero.priceLabel')}
      price={price}
      priceNote={t('check.hero.priceNote')}
      stepper={stepper}
    />
  );
}

function HeroMap() {
  const { t } = useTranslation(['smartCheck', 'common']);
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
      node: <AddressPin tone="smartcheck" label={t('common:addressPicker.pinLabel')} />,
    },
  ];

  return (
    <>
      <ReportMap
        label={t('check.hero.mapLabel', { city: HERO_CITY.name })}
        errorLabel={t('common:addressPicker.mapError')}
        center={center}
        zoom={15}
        bounds={boundsAround(center, HERO_MAP_RADIUS_M)}
        boundsPadding={0}
        overlays={overlays}
        markers={markers}
      />
      <p className="absolute top-3 left-3 z-3 inline-flex items-center gap-1.5 rounded-thumb bg-card/94 px-2.75 py-1.75 text-status font-bold text-info-ink shadow-report-label w560:top-auto w560:bottom-3.5 w560:left-3.5">
        <RouteIcon aria-hidden className="size-3.5" />
        {t('check.hero.mapCaption')}
      </p>
    </>
  );
}
