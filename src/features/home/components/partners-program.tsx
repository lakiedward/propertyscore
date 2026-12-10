import { HourglassIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PillLink } from '@/components/navigation/pill-link';
import { TextLink } from '@/components/navigation/text-link';
import { useBrandNames } from '../hooks/use-brand-names';
import { SectionTitle } from './section-title';
import { NumberedSteps } from './numbered-steps';

type PartnersProgramProps = {
  titleAs: 'h1' | 'h2';
  titleId: string;
  hasProgramLink: boolean;
};

export function PartnersProgram({ titleAs, titleId, hasProgramLink }: PartnersProgramProps) {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const steps = t('partners.steps', { returnObjects: true });

  return (
    <div className="page-wrap grid grid-cols-1 items-center gap-x-[clamp(40px,6vw,96px)] gap-y-10 w960:grid-cols-[1.15fr_0.85fr]">
      <div className="flex flex-col gap-5.5">
        <p className="text-center text-meta font-extrabold tracking-eyebrow text-muted-foreground uppercase w820:text-left">
          {t('partners.eyebrow')}
        </p>
        <SectionTitle
          as={titleAs}
          id={titleId}
          size="partners"
          className="mx-auto max-w-170 text-center text-brand w820:mx-0 w820:text-left"
          lead={t('partners.titleLead')}
          accent={<span className="marker-cta">{t('partners.titleAccent')}</span>}
        />
        <p className="max-w-140 text-lead-sm text-ink-soft">{t('partners.text', brands)}</p>
        <NumberedSteps
          tone="light"
          steps={steps.map((step) => ({ key: step.title, title: step.title, text: step.text }))}
        />
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3.5 w820:justify-start">
          {hasProgramLink ? (
            <PillLink to="/partners">{t('partners.programLink')}</PillLink>
          ) : (
            <PillLink to="/sign-up">{t('partners.cta')}</PillLink>
          )}
          <TextLink to="/login" className="hidden w820:inline">
            {t('partners.existing')}
          </TextLink>
        </div>
      </div>
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border-subtle bg-card p-9 text-center text-brand shadow-calculator w820:items-stretch w820:text-left">
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-cta px-3 py-1 text-meta font-extrabold tracking-eyebrow uppercase">
          <HourglassIcon aria-hidden className="size-3.5" />
          {t('partners.soon.badge')}
        </span>
        <p className="text-title-2xs leading-tight font-extrabold tracking-[-0.02em]">
          {t('partners.soon.title')}
        </p>
        <p className="text-body text-ink-soft">{t('partners.soon.text')}</p>
      </div>
    </div>
  );
}
