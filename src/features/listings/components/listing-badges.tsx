import { TrustBadge } from '@/components/trust/trust-badge';
import type { ListingVerification } from '../listing.types';

export function ListingBadges({
  listing,
}: {
  listing: { verification: ListingVerification | null; has_smart_check: boolean };
}) {
  const physical = listing.verification === 'physical';
  if (!physical && !listing.has_smart_check) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {physical ? <TrustBadge kind="physical" /> : null}
      {listing.has_smart_check ? <TrustBadge kind="online" /> : null}
    </span>
  );
}
