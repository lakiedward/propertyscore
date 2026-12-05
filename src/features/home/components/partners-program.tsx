import { HourglassIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PillLink } from '@/components/navigation/pill-link';
import { TextLink } from '@/components/navigation/text-link';
import { formatNumber } from '@/i18n/format';
import { useBrandNames } from '../hooks/use-brand-names';
import { SectionTitle } from './section-title';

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
        <p className="text-meta font-extrabold tracking-eyebrow text-muted-foreground uppercase">
          {t('partners.eyebrow')}
        </p>
        <SectionTitle
          as={titleAs}
          id={titleId}
          size="partners"
          className="max-w-170 text-brand"
          lead={t('partners.titleLead')}
          accent={<span className="marker-cta">{t('partners.titleAccent')}</span>}
        />
        <p className="max-w-140 text-lead-sm text-ink-soft">{t('partners.text', brands)}</p>
        <ol className="grid grid-cols-1 gap-3 w560:grid-cols-3">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="flex flex-col gap-0.75 rounded-lg border border-border-subtle bg-background p-3.5"
            >
              <span className="mb-1.5 grid size-7 place-items-center rounded-full bg-primary text-small font-extrabold text-on-inverse">
                {formatNumber(index + 1)}
              </span>
              <strong className="text-label font-extrabold text-brand">{step.title}</strong>
              <span className="text-meta text-muted-foreground">{step.text}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3.5">
          {hasProgramLink ? (
            <PillLink to="/partners">{t('partners.programLink')}</PillLink>
          ) : (
            <PillLink to="/sign-up">{t('partners.cta')}</PillLink>
          )}
          <TextLink to="/login">{t('partners.existing')}</TextLink>
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-card p-9 text-brand shadow-calculator">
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
