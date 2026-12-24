import { Link, useLocation } from '@tanstack/react-router';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  LoaderCircleIcon,
  LockIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useErrorMessage } from '@/i18n/error-message';
import { isAppError } from '@/lib/errors';
import { wizardPanelVariants } from '@/components/layout/wizard-panel';
import { useCreateOnlineReport } from '../api/smart-check.queries';
import type { CheckAccess } from '../check.utils';
import type { CheckDetailsSearch, CheckOrder } from '../smart-check.schemas';
import type { CoverageRefusal } from '../api/smart-check.api';
import { useCoverageMessage } from '../hooks/use-coverage-message';
import { useOrderAttempt } from '../hooks/use-order-attempt';
import { useSubmitLock } from '../hooks/use-submit-lock';
import { receiveReport } from '../order-request';
import { CheckOrderSummary } from './check-order-summary';
import { CheckSummaryBar } from './check-summary-bar';
import { cn } from '@/lib/utils';

const ADDRESS_REASONS = new Set([
  'address_invalid',
  'location_invalid',
  'smartCheckOutsideCoverage',
]);

const COVERAGE_REASONS = new Map<string, CoverageRefusal>([
  ['smartCheckOutsideCoverage', 'outside_coverage'],
  ['no_ready_snapshot', 'no_ready_snapshot'],
  ['location_invalid', 'location_invalid'],
]);

type CheckPaymentStepProps = {
  access: CheckAccess;
  priceRon: number | null;
  order: CheckOrder;
  details: CheckDetailsSearch;
  onBack: () => void;
  onChangeAddress: () => void;
  onCreated: (reportId: string) => void;
};

export function CheckPaymentStep({
  access,
  priceRon,
  order,
  details,
  onBack,
  onChangeAddress,
  onCreated,
}: CheckPaymentStepProps) {
  const { t } = useTranslation('smartCheck');

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-4.5 w1059:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section
          aria-label={t('check.payment.title')}
          className={cn('flex flex-col gap-5', wizardPanelVariants({ tone: 'smartcheck' }))}
        >
          {access !== 'guest' ? (
            <SignedInPayment
              access={access}
              order={order}
              onChangeAddress={onChangeAddress}
              onCreated={onCreated}
            />
          ) : (
            <SignedOutPayment />
          )}
        </section>
        <CheckOrderSummary address={order.address} priceRon={priceRon} />
      </div>
      <CheckSummaryBar
        step="payment"
        address={order.address}
        details={details}
        priceRon={priceRon}
        next={null}
        onBack={onBack}
      />
    </>
  );
}

function SignedOutPayment() {
  const { t } = useTranslation('smartCheck');
  const redirect = useLocation({ select: (location) => location.href });

  return (
    <div className="flex flex-col gap-4 rounded-lg bg-surface-sunken p-5">
      <div className="flex items-start gap-3">
        <LockIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-info" />
        <div className="flex flex-col gap-1">
          <h3 className="text-body font-extrabold">{t('check.payment.signedOut.title')}</h3>
          <p className="text-small text-muted-foreground">
            {t('check.payment.signedOut.description')}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button asChild size="lg" variant="info">
          <Link to="/login" search={{ redirect }}>
            {t('check.payment.signedOut.signIn')}
          </Link>
        </Button>
        <Button asChild size="lg" variant="outlineInfo">
          <Link to="/sign-up" search={{ redirect }}>
            {t('check.payment.signedOut.signUp')}
          </Link>
        </Button>
      </div>
    </div>
  );
}

type SignedInPaymentProps = {
  access: Exclude<CheckAccess, 'guest'>;
  order: CheckOrder;
  onChangeAddress: () => void;
  onCreated: (reportId: string) => void;
};

function SignedInPayment({ access, order, onChangeAddress, onCreated }: SignedInPaymentProps) {
  const { t } = useTranslation('smartCheck');
  const errorMessage = useErrorMessage();
  const coverageMessage = useCoverageMessage();
  const createReport = useCreateOnlineReport();
  const submitOnce = useSubmitLock();
  const startAttempt = useOrderAttempt();
  const reason = isAppError(createReport.error) ? createReport.error.reason : undefined;
  const coverageReason = reason === undefined ? undefined : COVERAGE_REASONS.get(reason);

  if (access === 'pending') {
    return <Skeleton className="h-24 rounded-lg" />;
  }

  if (access === 'error') {
    return (
      <Alert tone="error">
        <CircleAlertIcon aria-hidden />
        <AlertDescription>{t('check.payment.accessError')}</AlertDescription>
      </Alert>
    );
  }

  if (access === 'standard') {
    return (
      <Alert tone="info">
        <InfoIcon aria-hidden />
        <AlertTitle className="font-bold">{t('check.payment.comingSoon.title')}</AlertTitle>
        <AlertDescription>{t('check.payment.comingSoon.description')}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Alert tone="success">
        <CircleCheckIcon aria-hidden />
        <AlertTitle className="font-bold">{t('check.payment.unlimited.title')}</AlertTitle>
        <AlertDescription>{t('check.payment.unlimited.description')}</AlertDescription>
      </Alert>
      {createReport.isError ? (
        <Alert tone="error">
          <CircleAlertIcon aria-hidden />
          <AlertDescription className="flex flex-col items-start gap-3">
            {coverageReason ? coverageMessage(coverageReason) : errorMessage(createReport.error)}
            {reason && ADDRESS_REASONS.has(reason) ? (
              <Button type="button" variant="outlineInfo" size="sm" onClick={onChangeAddress}>
                {t('check.payment.changeAddress')}
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        variant="cta"
        size="lg"
        disabled={createReport.isPending}
        aria-busy={createReport.isPending}
        onClick={() => {
          submitOnce((unlock) => {
            const attempt = startAttempt(order);
            createReport.mutate(
              { attempt, order },
              {
                onSuccess: (reportId) => {
                  receiveReport(attempt, reportId);
                  onCreated(reportId);
                },
                onError: unlock,
              },
            );
          });
        }}
        className="self-stretch w480:self-start"
      >
        {createReport.isPending ? (
          <LoaderCircleIcon aria-hidden className="animate-spin" />
        ) : (
          <LockIcon aria-hidden />
        )}
        {createReport.isPending ? t('check.payment.generating') : t('check.payment.generate')}
      </Button>
    </div>
  );
}
