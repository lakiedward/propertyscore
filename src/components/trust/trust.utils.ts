export type TrustKind = 'physical' | 'online' | 'none';

export const TRUST_KEYS = {
  physical: { label: 'trust.physical' },
  online: { label: 'trust.smartcheck' },
  none: { label: 'trust.none' },
} as const satisfies Record<TrustKind, { label: string }>;
