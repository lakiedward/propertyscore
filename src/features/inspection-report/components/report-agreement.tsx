import { CheckIcon, FileSignatureIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { formatDate } from '@/i18n/format';
import type { ReportConsent } from '../inspection-report.types';

const CARD_CLASS = 'overflow-hidden rounded-lg border border-card bg-card shadow-card-soft';

type ReportAgreementProps = {
  consent: ReportConsent;
};

export function ReportAgreement({ consent }: ReportAgreementProps) {
  const { t } = useTranslation('inspectionReport');
  const signedOn = t('agreement.signedOn', { date: formatDate(consent.signed_at) });
  const icon = (
    <span className="grid size-9 shrink-0 place-items-center rounded-thumb bg-secondary text-brand">
      <FileSignatureIcon aria-hidden className="size-4.5" />
    </span>
  );

  if (!consent.sections) {
    return (
      <section className={CARD_CLASS}>
        <div className="flex min-h-16 items-center gap-3 px-3.5 py-2">
          {icon}
          <div className="flex min-w-0 flex-col">
            <h2 className="text-body-sm font-bold">{t('agreement.title')}</h2>
            <p className="text-caption text-muted-foreground">{signedOn}</p>
            {consent.signer_role === 'owner' ? (
              <p className="text-caption text-muted-foreground">{t('agreement.byOwner')}</p>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  return (
    <CollapsibleSection isCollapsible className={CARD_CLASS}>
      <h2>
        <CollapsibleSectionTrigger look="bar" className="min-h-16">
          {icon}
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="text-body-sm font-bold">{t('agreement.view')}</strong>
            <span className="text-caption text-muted-foreground">{signedOn}</span>
          </span>
        </CollapsibleSectionTrigger>
      </h2>
      <CollapsibleContent>
        <div className="flex flex-col gap-3.5 px-3.5 py-3.5 md:px-4.5">
          {consent.signer_name ? (
            <p className="text-small text-muted-foreground">
              {t('agreement.signer', { name: consent.signer_name })}
            </p>
          ) : null}
          <ol lang={consent.language ?? undefined} className="flex flex-col gap-3">
            {consent.sections.map((section) => (
              <li key={section.title} className="flex flex-col gap-1">
                <h3 className="text-body-sm font-bold">{section.title}</h3>
                <p className="text-small leading-copy whitespace-pre-line">{section.text}</p>
                <p className="flex items-start gap-1.5 text-small font-semibold">
                  {section.accepted ? (
                    <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : (
                    <XIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
                  )}
                  {section.check}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </CollapsibleContent>
    </CollapsibleSection>
  );
}
