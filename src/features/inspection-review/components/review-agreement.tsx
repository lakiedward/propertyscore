import { useQuery } from '@tanstack/react-query';
import { CheckIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/i18n/format';
import { useErrorMessage } from '@/i18n/error-message';
import { inspectionReviewQueries } from '../api/inspection-review.queries';
import type { InspectionReview } from '../inspection-review.types';

type ReviewAgreementProps = {
  inspectionId: string;
  consent: NonNullable<InspectionReview['consent']>;
};

export function ReviewAgreement({ inspectionId, consent }: ReviewAgreementProps) {
  const { t } = useTranslation(['inspectionReview', 'common']);
  const errorMessage = useErrorMessage();
  const [isSignatureShown, setIsSignatureShown] = useState(false);
  const signature = useQuery({
    ...inspectionReviewQueries.signature(inspectionId),
    enabled: isSignatureShown,
  });

  return (
    <div className="flex flex-col gap-3.5 px-3.5 py-3.5 md:px-4.5">
      <p className="text-small text-muted-foreground">
        {t('agreement.signed', {
          name: consent.signer_name,
          date: formatDateTime(consent.signed_at),
        })}
      </p>
      <ol lang={consent.language} className="flex flex-col gap-3">
        {consent.sections.map((section) => (
          <li key={section.title} className="flex flex-col gap-1">
            <h4 className="text-body-sm font-bold">{section.title}</h4>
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
      {!isSignatureShown ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="touch-target self-start"
          onClick={() => {
            setIsSignatureShown(true);
          }}
        >
          {t('agreement.showSignature')}
        </Button>
      ) : signature.data ? (
        <img
          src={signature.data}
          alt={t('agreement.signatureAlt', { name: consent.signer_name })}
          className="h-45 w-full max-w-md rounded-md border border-border bg-card object-contain"
        />
      ) : signature.isError ? (
        <Alert tone="error">
          <AlertDescription>{errorMessage(signature.error)}</AlertDescription>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="touch-target mt-1.5 w-fit"
            onClick={() => void signature.refetch()}
          >
            {t('common:actions.retry')}
          </Button>
        </Alert>
      ) : (
        <Skeleton className="h-45 w-full max-w-md" />
      )}
    </div>
  );
}
