import { CalendarCheckIcon, ClockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import inspectorImage from '@/assets/home/inspection-window.webp';
import { useSiteHero } from '@/components/layout/site-hero';
import { WizardHero, type WizardHeroFact } from '@/components/layout/wizard-hero';
import { WizardStepHeader } from '@/components/layout/wizard-step-header';
import { Stepper } from '@/components/navigation/stepper';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatPrice } from '@/i18n/format';

const BOOKING_STEP_KEYS = ['requester', 'home', 'date', 'access', 'payment'] as const;

const INCLUDES = ['checks', 'report', 'photos', 'tour', 'plan', 'listing'] as const;

type BookingHeroProps = {
  step: number;
};

export function BookingHero({ step }: BookingHeroProps) {
  const { t } = useTranslation('inspections');
  useSiteHero(step > 1 ? null : 'physical');
  const price = formatPrice(SERVICE_PRICES.physical.amount, SERVICE_PRICES.physical.currency);
  const stepper = (
    <Stepper
      label={t('booking.steps.label')}
      steps={BOOKING_STEP_KEYS.map((key) => t(`booking.steps.${key}`))}
      current={step - 1}
    />
  );

  const facts: WizardHeroFact[] = [
    { key: 'duration', icon: ClockIcon, text: t('booking.hero.duration') },
    { key: 'reschedule', icon: CalendarCheckIcon, text: t('booking.hero.reschedule') },
  ];

  if (step > 1) {
    return (
      <WizardStepHeader
        tone="physical"
        title={t('booking.hero.title')}
        price={price}
        priceNote={t('booking.hero.priceNote')}
        stepper={stepper}
      />
    );
  }

  return (
    <WizardHero
      tone="physical"
      eyebrow={t('booking.hero.eyebrow')}
      title={t('booking.hero.title')}
      text={t('booking.hero.text')}
      includesLabel={t('booking.hero.includesLabel')}
      includes={INCLUDES.map((key) => ({ key, text: t(`booking.hero.includes.${key}`) }))}
      facts={facts}
      media={
        <img
          src={inspectorImage}
          alt={t('booking.hero.imageAlt')}
          className="size-full object-cover"
        />
      }
      priceLabel={t('booking.hero.priceLabel')}
      price={price}
      priceNote={t('booking.hero.priceNote')}
      stepper={stepper}
    />
  );
}
