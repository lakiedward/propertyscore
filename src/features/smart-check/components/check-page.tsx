import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { LngLat } from '@/components/map/map.config';
import { useAuth } from '@/features/auth';
import { smartCheckQueries } from '../api/smart-check.queries';
import { CHECK_PRICE_RON, type CheckAccess } from '../check.utils';
import {
  CHECK_STEPS,
  type CheckDetailsSearch,
  type CheckOrder,
  type CheckSearch,
  type CheckStep,
} from '../smart-check.schemas';
import { ListingCheckPage } from './listing-check-page';
import { CheckAddressStep } from './check-address-step';
import { CheckConfirmStep } from './check-confirm-step';
import { CheckDetailsStep } from './check-details-step';
import { CheckGeneratingStep } from './check-generating-step';
import { CheckHero } from './check-hero';
import { CheckPaymentStep } from './check-payment-step';

const route = getRouteApi('/_site/check');

type Location = { address: string; pin: LngLat };

function pinOf(search: CheckSearch): LngLat | null {
  return search.lat !== undefined && search.lng !== undefined ? [search.lng, search.lat] : null;
}

function locationOf(search: CheckSearch): Location | undefined {
  const pin = pinOf(search);
  return search.address !== undefined && pin ? { address: search.address, pin } : undefined;
}

function detailsOf(search: CheckSearch): CheckDetailsSearch {
  return {
    rooms: search.rooms,
    area: search.area,
    floor: search.floor,
    floors: search.floors,
    elevator: search.elevator,
    year: search.year,
  };
}

function effectiveStep(search: CheckSearch, hasLocation: boolean): CheckStep {
  const step = search.step ?? 'address';
  if (step !== 'address' && !hasLocation) {
    return 'address';
  }
  if (step === 'done' && search.report === undefined) {
    return 'payment';
  }
  return step;
}

export function CheckPage() {
  const { t, i18n } = useTranslation('smartCheck');
  const titleId = useId();
  const { user } = useAuth();
  const entitlement = useQuery(smartCheckQueries.unlimitedAccess(user?.id ?? null));
  const access: CheckAccess = !user
    ? 'guest'
    : entitlement.status === 'success'
      ? entitlement.data
        ? 'unlimited'
        : 'standard'
      : entitlement.status;
  const priceRon =
    access === 'guest' || access === 'standard'
      ? CHECK_PRICE_RON
      : access === 'unlimited'
        ? 0
        : null;
  const search = route.useSearch();
  const navigate = route.useNavigate();
  if (search.listing)
    return (
      <ListingCheckPage
        key={search.listing + (user?.id ?? '')}
        id={search.listing}
        ownerId={user?.id ?? ''}
        access={access}
      />
    );
  const location = locationOf(search);
  const step = effectiveStep(search, location !== undefined);
  const details = detailsOf(search);

  const goTo = (next: CheckStep, changes: Partial<CheckSearch> = {}) => {
    void navigate({
      search: (previous) => ({ ...previous, ...changes, step: next }),
      resetScroll: true,
    });
  };

  const withLocation = ({ address, pin }: Location): Partial<CheckSearch> => ({
    address: address.trim() || undefined,
    lng: pin[0],
    lat: pin[1],
  });

  const order: CheckOrder | undefined = location
    ? {
        ...details,
        address: location.address,
        longitude: location.pin[0],
        latitude: location.pin[1],
        locale: i18n.resolvedLanguage ?? i18n.language,
      }
    : undefined;

  const stepNumber = CHECK_STEPS.indexOf(step) + 1;

  return (
    <div className="bg-surface-warm">
      <CheckHero step={step} priceRon={priceRon} />
      <div className="page-wrap pt-6 pb-16 sm:pt-9 sm:pb-24">
        <section
          aria-labelledby={step === 'done' ? undefined : titleId}
          className="flex min-w-0 flex-col gap-4.5"
        >
          {step === 'done' ? null : (
            <div className="flex flex-col gap-1">
              <span className="text-eyebrow text-info-ink-muted">
                {t('check.stepOf', { step: stepNumber, total: CHECK_STEPS.length })}
              </span>
              <h2 id={titleId} className="text-h2">
                {t(`check.heading.${step}.title`)}
              </h2>
              <p className="text-muted-foreground">{t(`check.heading.${step}.help`)}</p>
            </div>
          )}
          {step === 'address' || !location || !order ? (
            <CheckAddressStep
              priceRon={priceRon}
              details={details}
              initialAddress={search.address ?? ''}
              initialPin={pinOf(search)}
              onContinue={(next) => {
                goTo('confirm', withLocation(next));
              }}
            />
          ) : step === 'confirm' ? (
            <CheckConfirmStep
              address={location.address}
              pin={location.pin}
              details={details}
              priceRon={priceRon}
              onBack={(next) => {
                goTo('address', withLocation(next));
              }}
              onContinue={(next) => {
                goTo('details', withLocation(next));
              }}
            />
          ) : step === 'details' ? (
            <CheckDetailsStep
              priceRon={priceRon}
              address={location.address}
              initialDetails={details}
              onBack={() => {
                goTo('confirm');
              }}
              onContinue={(next) => {
                goTo('payment', {
                  rooms: next.rooms,
                  area: next.area,
                  floor: next.floor,
                  floors: next.floors,
                  elevator: next.elevator,
                  year: next.year,
                });
              }}
            />
          ) : step === 'payment' ? (
            <CheckPaymentStep
              key={user?.id}
              access={access}
              priceRon={priceRon}
              order={order}
              details={details}
              onBack={() => {
                goTo('details');
              }}
              onChangeAddress={() => {
                goTo('address');
              }}
              onCreated={(reportId) => {
                goTo('done', { report: reportId });
              }}
            />
          ) : search.report ? (
            <CheckGeneratingStep key={search.report} reportId={search.report} order={order} />
          ) : null}
        </section>
      </div>
    </div>
  );
}
