import { useIsMutating } from '@tanstack/react-query';
import { PenLineIcon, TriangleAlertIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/forms/segmented-control';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { SUPPORTED_LOCALES, type Locale } from '@/i18n/i18n';
import { formatDate } from '@/i18n/format';
import { localizedText } from '@/i18n/localized';
import { canStartAt } from '@/lib/bucharest-time';
import { isAppError } from '@/lib/errors';
import { oneOf } from '@/lib/utils';
import { versionLabel } from '@/lib/version-label';
import { useStartInspection } from '../api/field-inspection.queries';
import { noAccessKey } from '../api/no-access.queries';
import { refuseConsentKey } from '../api/refuse-consent.queries';
import type { Workspace } from '../field-inspection.types';
import { missingPublication } from '../field-inspection.utils';
import { useNow } from '../hooks/use-now';
import { isFutureTime, isMarkedWithoutAccess, visitInstant } from '../no-access.utils';
import { ConsentSection } from './consent-section';
import { EarlyStart, type EarlyAgreement } from './early-start';
import { SignaturePad } from './signature-pad';

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

const CLOCK_TICK_MS = 30_000;

type ConsentStepProps = {
  workspace: Workspace;
  isGone: boolean;
};

export function ConsentStep({ workspace, isGone }: ConsentStepProps) {
  const { t } = useTranslation('fieldInspection');
  const { t: tCommon } = useTranslation('common');
  const signerTitleId = useId();
  const statusId = useId();
  const signRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const { inspection, sections, consent } = workspace;
  const isSigned = consent !== null;
  const hasSections = sections.length > 0;
  const unpublished = isSigned ? null : missingPublication(workspace);
  const unpublishedText = unpublished ? t(`consent.unpublished.${unpublished}`) : null;
  const [language, setLanguage] = useState<Locale>(
    oneOf(SUPPORTED_LOCALES, consent?.language ?? '') ?? 'ro',
  );
  const [checked, setChecked] = useState<ReadonlySet<string>>(
    () => new Set(isSigned ? sections.map((section) => section.id) : []),
  );
  const [signature, setSignature] = useState<Blob | null>(null);
  const start = useStartInspection(inspection.id);
  const isRefusing = useIsMutating({ mutationKey: refuseConsentKey(inspection.id) }) > 0;
  const isMarking = useIsMutating({ mutationKey: noAccessKey(inspection.id) }) > 0;
  const isMarked = isMarkedWithoutAccess(inspection);
  const isLocked = isGone || isMarked;
  const now = useNow(CLOCK_TICK_MS);
  const [keptAgreement, setAgreement] = useState<EarlyAgreement | null>(null);
  const [refusedEarlyFor, setRefusedEarlyFor] = useState<string | null>(null);
  const agreement =
    keptAgreement?.startsAt === inspection.starts_at
      ? keptAgreement
      : { startsAt: inspection.starts_at, isAgreed: false, time: '' };
  const agreedAt = visitInstant(inspection.starts_at, agreement.time);
  const isAgreementFuture = agreedAt !== null && isFutureTime(agreedAt, now);
  const isStartable = canStartAt(inspection.starts_at, now);
  const isEarly =
    isStartable &&
    !isSigned &&
    !isLocked &&
    unpublishedText === null &&
    (now < new Date(inspection.starts_at) || refusedEarlyFor === inspection.starts_at);
  const isAgreementMissing =
    isEarly && (!agreement.isAgreed || agreedAt === null || isAgreementFuture);
  const missingChecks = sections.length - checked.size;
  const missingText =
    missingChecks > 0 && !signature
      ? t('consent.missingBoth', { count: missingChecks })
      : missingChecks > 0
        ? t('consent.missingChecks', { count: missingChecks })
        : signature
          ? isAgreementMissing
            ? t('early.missing')
            : null
          : t('consent.missingSignature');
  const canSign =
    !isSigned &&
    !isLocked &&
    unpublishedText === null &&
    missingText === null &&
    isStartable &&
    !start.isPending;
  const signedAt = consent ? formatDate(consent.signed_at, TIME) : null;

  const hasRefusal = start.isError;
  useEffect(() => {
    if (hasRefusal) {
      (signRef.current?.disabled ? statusRef : signRef).current?.focus();
    }
  }, [hasRefusal, unpublishedText]);

  return (
    <div className="grid grid-cols-1 items-start gap-4 @3xl:grid-cols-[minmax(0,1fr)_340px]">
      {unpublishedText ? (
        <Alert tone="warning" className="@3xl:col-span-full">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle className="font-bold">{unpublishedText}</AlertTitle>
        </Alert>
      ) : null}
      <div className="flex min-w-0 flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title-xs leading-tight font-extrabold">{t('consent.title')}</h2>
          {hasSections ? (
            <SegmentedControl
              ariaLabel={t('consent.languageLabel')}
              value={language}
              onChange={setLanguage}
              size="md"
              options={SUPPORTED_LOCALES.map((option) => ({
                value: option,
                label: tCommon(`language.short.${option}`),
                lang: option,
              }))}
            />
          ) : null}
        </div>
        {hasSections ? (
          <FieldSet className="min-w-0 gap-3.5">
            <FieldLegend className="sr-only">{t('consent.title')}</FieldLegend>
            {sections.map((section, index) => {
              return (
                <ConsentSection
                  key={section.id}
                  number={index + 1}
                  language={language}
                  title={localizedText(section.title_ro, section.title_en, language)}
                  text={localizedText(section.text_ro, section.text_en, language)}
                  checkLabel={localizedText(section.check_ro, section.check_en, language)}
                  meta={t('consent.version', {
                    version:
                      workspace.consentVersion === null
                        ? ''
                        : versionLabel(workspace.consentVersion),
                  })}
                  isChecked={checked.has(section.id)}
                  isDisabled={isSigned || isLocked || unpublishedText !== null}
                  onCheckedChange={(isChecked) => {
                    setChecked((current) => {
                      const next = new Set(current);
                      if (isChecked) {
                        next.add(section.id);
                      } else {
                        next.delete(section.id);
                      }
                      return next;
                    });
                  }}
                />
              );
            })}
          </FieldSet>
        ) : null}
      </div>
      <section
        aria-labelledby={signerTitleId}
        className="flex flex-col gap-3 rounded-xl border border-card bg-card p-4.5 shadow-card-soft @3xl:sticky @3xl:top-4"
      >
        <h3 id={signerTitleId} className="text-base font-bold">
          {t('consent.signerTitle')}
        </h3>
        <dl className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-small">
          {isGone ? null : (
            <>
              <dt className="text-muted-foreground">{t('consent.signer')}</dt>
              <dd className="font-semibold">{consent?.signer_name ?? inspection.access_name}</dd>
              <dt className="text-muted-foreground">{t('consent.phone')}</dt>
              <dd className="font-semibold tabular-nums">{inspection.access_phone}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{t('consent.inspector')}</dt>
          <dd className="font-semibold">{inspection.inspector_name}</dd>
          <dt className="text-muted-foreground">{t('consent.date')}</dt>
          <dd className="font-semibold tabular-nums">
            {formatDate(consent?.signed_at ?? new Date(), {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </dd>
        </dl>
        {isSigned ? (
          <p role="status" className="text-small font-bold text-success">
            {t('consent.signedAt', { time: signedAt })}
          </p>
        ) : unpublishedText || isLocked ? null : (
          <SignaturePad
            label={t('consent.signatureLabel')}
            areaLabel={t('consent.signatureArea')}
            placeholder={t('consent.signaturePlaceholder')}
            clearLabel={t('consent.clear')}
            signer={inspection.access_name}
            isDisabled={!isStartable}
            onChange={setSignature}
          />
        )}
        {isEarly ? (
          <EarlyStart
            agreement={agreement}
            isFuture={isAgreementFuture}
            isDisabled={start.isPending}
            onChange={setAgreement}
          />
        ) : null}
        <Button
          ref={signRef}
          type="button"
          variant="cta"
          aria-describedby={statusId}
          className="w-full"
          disabled={!canSign || isRefusing || isMarking}
          aria-busy={start.isPending}
          onClick={() => {
            if (!signature) {
              return;
            }
            start.mutate(
              {
                signature,
                signerName: inspection.access_name,
                language,
                sectionIds: [...checked],
                clientAgreedAt:
                  isEarly && agreedAt !== null
                    ? new Date(Math.min(agreedAt.getTime(), Date.now())).toISOString()
                    : null,
              },
              {
                onError: (error) => {
                  if (isAppError(error) && error.reason === 'early_start_not_agreed') {
                    setRefusedEarlyFor(inspection.starts_at);
                  }
                },
              },
            );
          }}
        >
          <PenLineIcon aria-hidden />
          {isSigned
            ? t('consent.signedAt', { time: signedAt })
            : start.isPending
              ? t('consent.signing')
              : t('consent.sign')}
        </Button>
        <p
          ref={statusRef}
          id={statusId}
          tabIndex={-1}
          className="rounded-sm text-center text-caption font-bold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          {isSigned
            ? t('consent.signedNote')
            : isMarked && !isGone
              ? tCommon('errors.reasons.access_report_active')
              : (unpublishedText ??
                (isStartable ? (missingText ?? t('consent.ready')) : t('consent.notStartable')))}
        </p>
      </section>
    </div>
  );
}
