import { cva } from 'class-variance-authority';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { useTrustLabel } from '@/hooks/use-trust-label';
import { formatNumber } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { TRUST_KEYS, type TrustKind } from './trust.utils';

const trustBadgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border font-bold whitespace-nowrap',
  {
    variants: {
      kind: {
        physical: 'border-transparent bg-trust-physical text-trust-physical-foreground',
        online: 'border-transparent bg-info text-info-foreground',
        none: 'border-dashed border-trust-none-border bg-card text-trust-none-foreground',
      },
      size: {
        sm: 'h-6 pr-2.5 pl-1 text-meta',
        md: 'h-8 pr-3 pl-1.5 text-caption',
      },
    },
    compoundVariants: [
      { kind: 'none', size: 'sm', className: 'pl-2.5' },
      { kind: 'none', size: 'md', className: 'pl-3' },
    ],
  },
);

const LOGO_SIZE = { sm: '2xs', md: 'xs' } as const;

type TrustBadgeProps = {
  kind: TrustKind;
  score?: number | null | undefined;
  size?: 'sm' | 'md';
  className?: string;
};

export function TrustBadge({ kind, score, size = 'sm', className }: TrustBadgeProps) {
  const { t } = useTranslation();
  const trustLabel = useTrustLabel();
  const logoSize = LOGO_SIZE[size];

  return (
    <span className={cn(trustBadgeVariants({ kind, size }), className)}>
      <span className="sr-only">{trustLabel(kind, score)}</span>
      {kind === 'physical' ? (
        <Logo product="physical" tone="inverse" size={logoSize} isDecorative />
      ) : null}
      {kind === 'online' ? (
        <Logo product="smartcheck" tone="inverse" size={logoSize} isDecorative />
      ) : null}
      {kind === 'none' ? <span aria-hidden="true">{t(TRUST_KEYS[kind].short)}</span> : null}
      {kind === 'online' && score != null ? (
        <span aria-hidden="true" className="rounded-full bg-on-inverse/20 px-1.5 tabular-nums">
          {formatNumber(score)}
        </span>
      ) : null}
    </span>
  );
}
