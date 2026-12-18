import { useTranslation } from 'react-i18next';
import { TrustBadge } from '@/components/trust/trust-badge';
import type { ListingVerification } from '../listing.types';

export function ListingBadges({
  listing,
}: {
  listing: { verification: ListingVerification | null; has_smart_check: boolean };
}) {
  const { t } = useTranslation();
  const physical = listing.verification === 'physical';
  if (!physical && !listing.has_smart_check) return null;
  return (
    <span className="flex flex-wrap items-start gap-1">
      {physical ? <TrustBadge kind="physical" /> : null}
      {listing.has_smart_check ? (
        <span className="inline-flex flex-col items-center rounded-md bg-info px-1 pb-1 text-info-foreground">
          <TrustBadge kind="online" className="px-1" />
          <span aria-hidden="true" className="text-meta leading-tight font-medium">
            {t('trust.areaReport')}
          </span>
        </span>
      ) : null}
    </span>
  );
}
