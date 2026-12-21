import { useTranslation } from 'react-i18next';
import { BrandMark } from '@/components/brand/brand-mark';
import { TrustBadge } from '@/components/trust/trust-badge';
import { useTrustLabel } from '@/hooks/use-trust-label';
import type { ListingVerification } from '../listing.types';

export function ListingBadges({
  listing,
}: {
  listing: { verification: ListingVerification | null; has_smart_check: boolean };
}) {
  const { t } = useTranslation();
  const trustLabel = useTrustLabel();
  const physical = listing.verification === 'physical';
  if (!physical && !listing.has_smart_check) return null;
  return (
    <span className="flex max-w-full flex-wrap items-start gap-1">
      {physical ? <TrustBadge kind="physical" /> : null}
      {listing.has_smart_check ? (
        <span className="inline-flex h-6 max-w-full items-center gap-1 rounded-full border border-transparent bg-info pr-2.5 pl-1.5 text-meta leading-none whitespace-nowrap text-info-foreground">
          <span className="sr-only">{trustLabel('online')}</span>
          <BrandMark
            product="smartcheck"
            tone="inverse"
            size={null}
            className="h-4 w-auto shrink-0"
            isDecorative
          />
          <span aria-hidden="true" className="shrink-0 font-bold text-info-foreground">
            {t('brand.smartcheck')}
          </span>
          <span aria-hidden="true" className="shrink-0 text-on-info-soft">
            ·
          </span>
          <span aria-hidden="true" className="min-w-0 truncate font-medium text-on-info-soft">
            {t('trust.areaReport')}
          </span>
        </span>
      ) : null}
    </span>
  );
}
