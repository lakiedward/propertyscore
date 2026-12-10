import { Trans, useTranslation } from 'react-i18next';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import { PricingComparison, type ComparisonValue } from '@/components/property/pricing-comparison';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatPrice } from '@/i18n/format';
import { useBrandNames } from '../hooks/use-brand-names';

const COMPARISON_ROWS = [
  { id: 'area', physical: 'yes', smartCheck: 'yes' },
  { id: 'visit', physical: 'yes', smartCheck: 'no' },
  { id: 'issues', physical: 'yes', smartCheck: 'no' },
  { id: 'media', physical: 'yes', smartCheck: 'no' },
  { id: 'listing', physical: 'yes', smartCheck: 'partial' },
] as const satisfies readonly {
  id: string;
  physical: ComparisonValue;
  smartCheck: ComparisonValue;
}[];

const PHYSICAL_COLUMN = 'physical';
const SMART_CHECK_COLUMN = 'smartCheck';

export function ServiceComparison() {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const physicalPrice = formatPrice(
    SERVICE_PRICES.physical.amount,
    SERVICE_PRICES.physical.currency,
  );
  const smartCheckPrice = formatPrice(
    SERVICE_PRICES.smartCheck.amount,
    SERVICE_PRICES.smartCheck.currency,
  );

  return (
    <div className="mt-16 flex flex-col pb-5.5 w820:mt-3.75 w820:rounded-xl w820:border w820:border-card w820:bg-card w820:p-7 w820:shadow-card-soft">
      <h3 className="text-center text-h3 font-extrabold tracking-[-0.025em] text-brand w820:text-left">
        {t('pricing.comparison.title')}
      </h3>
      <p className="mt-1.5 mb-5.5 max-w-160 text-body text-muted-foreground">
        <Trans
          t={t}
          i18nKey="pricing.comparison.intro"
          values={brands}
          components={{ strong: <strong className="font-bold text-foreground" /> }}
        />
      </p>
      <PricingComparison
        caption={t('pricing.comparison.label', brands)}
        featureHeader={t('pricing.comparison.featureColumn')}
        valueLabels={{
          yes: t('pricing.comparison.values.yes'),
          no: t('pricing.comparison.values.no'),
          partial: t('pricing.comparison.values.partial'),
        }}
        columns={[
          {
            key: PHYSICAL_COLUMN,
            label: brands.physical,
            tone: 'physical',
            shortHeader: (
              <>
                <BrandMark product="physical" size={32} />
                <span className="sr-only">{brands.physical}</span>
              </>
            ),
            header: (
              <span className="flex flex-wrap items-center justify-between gap-2">
                <Logo product="physical" size="sm" />
                <span className="text-label whitespace-nowrap text-brand">{physicalPrice}</span>
              </span>
            ),
          },
          {
            key: SMART_CHECK_COLUMN,
            label: brands.smartCheck,
            tone: 'online',
            shortHeader: (
              <>
                <BrandMark product="smartcheck" size={32} />
                <span className="sr-only">{brands.smartCheck}</span>
              </>
            ),
            header: (
              <span className="flex flex-wrap items-center justify-between gap-2">
                <Logo product="smartcheck" size="sm" />
                <span className="text-label whitespace-nowrap text-info">{smartCheckPrice}</span>
              </span>
            ),
          },
        ]}
        rows={COMPARISON_ROWS.map((row) => ({
          key: row.id,
          label: t(`pricing.comparison.rows.${row.id}.label`),
          note:
            row.id === 'listing' ? t('pricing.comparison.rows.listing.note', brands) : undefined,
          cells: [
            {
              value: row.physical,
              text: t(`pricing.comparison.rows.${row.id}.physical`, brands),
            },
            { value: row.smartCheck, text: t(`pricing.comparison.rows.${row.id}.smartCheck`) },
          ],
        }))}
      />
    </div>
  );
}
