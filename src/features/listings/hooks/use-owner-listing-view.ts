import { useTranslation } from 'react-i18next';
import { formatPrice, toCurrency } from '@/i18n/format';
import type { OwnerListing } from '../api/listings.api';
import { LISTING_STATUS_META } from '../listing-status';
import { useCardFacts } from './use-card-facts';

export function useOwnerListingView() {
  const { t } = useTranslation('myListings');
  const cardFacts = useCardFacts();

  return (listing: OwnerListing) => {
    const meta = LISTING_STATUS_META[listing.status];
    return {
      isPublished: listing.status === 'approved',
      price: formatPrice(listing.price, toCurrency(listing.currency)),
      isRent: listing.transaction === 'rent',
      facts: cardFacts(listing.rooms, listing.area_m2),
      status: { tone: meta.tone, icon: meta.icon, label: t(`status.${listing.status}`) },
    };
  };
}
