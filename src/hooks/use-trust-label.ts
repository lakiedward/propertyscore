import { useTranslation } from 'react-i18next';
import { TRUST_KEYS, type TrustKind } from '@/components/trust/trust.utils';

export function useTrustLabel(): (kind: TrustKind) => string {
  const { t } = useTranslation();
  return (kind) => t(TRUST_KEYS[kind].label);
}
