import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { AddressPinMap } from '@/components/map/address-pin-map';
import { ownerCheckOptions, createListingOnlineReport } from '@/features/listings';
import { useErrorMessage } from '@/i18n/error-message';
import { isAppError } from '@/lib/errors';
import { findCoveredCity } from '@/lib/geocoding/address-match';
import { smartCheckQueries } from '../api/smart-check.queries';
import type { CheckAccess } from '../check.utils';
import type { CheckDetailsSearch, CheckOrder } from '../smart-check.schemas';
import { useCheckAddressLabels } from '../hooks/use-check-address-labels';
import { useCoverageCheck } from '../hooks/use-coverage-check';
import { useOrderAttempt } from '../hooks/use-order-attempt';
import { useSubmitLock } from '../hooks/use-submit-lock';
import { receiveReport, sendOrder, type OrderAttempt } from '../order-request';
import { CheckOutsideNotice } from './check-outside-notice';
import { CheckDetailsStep } from './check-details-step';
import { CheckGeneratingStep } from './check-generating-step';

export function ListingCheckPage({
  id,
  ownerId,
  access,
}: {
  id: string;
  ownerId: string;
  access: CheckAccess;
}) {
  const { t } = useTranslation('smartCheck');
  const listing = useQuery(ownerCheckOptions(ownerId, id));
  const data = listing.data;
  return (
    <div className="page-wrap flex flex-col gap-2 py-2 pb-24">
      <Link
        className="inline-flex min-h-11 items-center self-start font-bold text-info-ink underline"
        to="/account/listings"
      >
        {t('listing.back')}
      </Link>
      {!ownerId || listing.isError || (access !== 'pending' && access !== 'unlimited') ? (
        <p role="alert">{t('listing.unavailable')}</p>
      ) : !data || access === 'pending' ? (
        <p role="status">{t('listing.loading')}</p>
      ) : (
        <ListingOrder
          key={id + data.updated_at}
          id={id}
          updatedAt={data.updated_at}
          title={data.title}
          address={[data.street_label, data.city].join(', ')}
          longitude={data.longitude}
          latitude={data.latitude}
          refresh={() => {
            void listing.refetch();
          }}
        />
      )}
    </div>
  );
}

type ListingOrderProps = {
  id: string;
  updatedAt: string;
  title: string;
  address: string;
  longitude: number;
  latitude: number;
  refresh: () => void;
};

function ListingOrder({
  title,
  id,
  updatedAt,
  address,
  longitude,
  latitude,
  refresh,
}: ListingOrderProps) {
  const { t, i18n } = useTranslation('smartCheck');
  const labels = useCheckAddressLabels();
  const [step, setStep] = useState<'confirm' | 'details' | 'review'>('confirm');
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [step]);
  const [details, setDetails] = useState<CheckDetailsSearch>({});
  const pin: [number, number] = [longitude, latitude];
  const coverage = useCoverageCheck({ address, pin });
  const refusal = coverage.refusalAt(pin);
  const outside = !findCoveredCity(pin);
  const client = useQueryClient();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const listingOrder = { ...details, locale };
  const create = useMutation({
    mutationFn: ({ attempt, sent }: { attempt: OrderAttempt; sent: typeof listingOrder }) =>
      sendOrder(attempt, (requestId) => createListingOnlineReport(id, updatedAt, sent, requestId)),
    meta: { silent: true },
    onSuccess: () => client.invalidateQueries({ queryKey: smartCheckQueries.reports() }),
  });
  const submitOnce = useSubmitLock();
  const startAttempt = useOrderAttempt();
  const message = useErrorMessage();
  const order: CheckOrder = {
    ...details,

    address,
    longitude,
    latitude,
    locale,
  };
  if (create.data) return <CheckGeneratingStep reportId={create.data} order={order} />;
  const stale = isAppError(create.error) && create.error.code === 'conflict';
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <h1
        ref={heading}
        tabIndex={-1}
        className="scroll-mt-[calc(var(--header-height)+12px)] text-h2 wrap-anywhere"
      >
        {step === 'details'
          ? t('check.heading.details.title')
          : step === 'review'
            ? t('listing.review')
            : t('listing.title')}
      </h1>
      <div className="wrap-anywhere">
        <p className="text-body font-bold">{title}</p>
        <p>{address}</p>
      </div>
      <p className="text-body-sm text-muted-foreground">{t('listing.fixed')}</p>
      {step === 'confirm' ? (
        <>
          <AddressPinMap
            tone="smartcheck"
            label={labels.mapLabel}
            pinLabel={labels.pinLabel}
            errorText={labels.mapError}
            pin={pin}
            focusRequest={0}
            isPickable={false}
            onPin={() => undefined}
            className="h-52 sm:h-80"
          />
          {outside ? (
            <CheckOutsideNotice />
          ) : refusal ? (
            <CheckOutsideNotice reason={refusal} />
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Button
              asChild
              variant="outlineInfo"
              className="h-auto min-h-11 max-w-full min-w-0 py-2 text-center wrap-anywhere whitespace-normal"
            >
              <Link to="/check" search={{}}>
                {t('listing.exit')}
              </Link>
            </Button>
            <Button
              variant="info"
              disabled={outside || coverage.isChecking}
              onClick={() => coverage.verify(pin, () => setStep('details'))}
            >
              {t('listing.confirm')}
            </Button>
          </div>
        </>
      ) : step === 'details' ? (
        <CheckDetailsStep
          address={address}
          initialDetails={details}
          priceRon="included"
          onBack={() => setStep('confirm')}
          onContinue={(next) => {
            setDetails(next);
            setStep('review');
          }}
        />
      ) : (
        <>
          {create.isError ? (
            <p role="alert">{stale ? t('listing.changed') : message(create.error)}</p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outlineInfo"
              disabled={create.isPending}
              onClick={() => {
                create.reset();
                setStep('confirm');
                refresh();
              }}
            >
              {t('listing.reload')}
            </Button>
            <Button
              variant="info"
              disabled={create.isPending || stale}
              onClick={() => {
                submitOnce((unlock) => {
                  const attempt = startAttempt({ id, updatedAt, ...listingOrder });
                  create.mutate(
                    { attempt, sent: listingOrder },
                    {
                      onSuccess: (reportId) => {
                        receiveReport(attempt, reportId);
                      },
                      onError: unlock,
                    },
                  );
                });
              }}
            >
              {create.isPending ? t('check.payment.generating') : t('check.payment.generate')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
