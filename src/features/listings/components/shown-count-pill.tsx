import { useTranslation } from 'react-i18next';

type ShownCountPillProps = {
  count: number | undefined;
};

export function ShownCountPill({ count }: ShownCountPillProps) {
  const { t } = useTranslation('listings');

  return (
    <p
      aria-live="polite"
      className="rounded-full bg-map-count px-3 py-1.5 text-meta font-control text-primary-foreground shadow-map-count empty:hidden"
    >
      {count === undefined ? null : t('explore.shown', { count })}
    </p>
  );
}
