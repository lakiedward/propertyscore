import { useState } from 'react';
import type { LngLat } from '@/lib/geocoding/lng-lat';
import { logger } from '@/lib/logger';
import type { CoverageRefusal } from '../api/smart-check.api';
import { useCheckOnlineCoverage } from '../api/smart-check.queries';

type Refusal = { pin: LngLat; reason: CoverageRefusal };

function isSamePin(left: LngLat, right: LngLat) {
  return left[0] === right[0] && left[1] === right[1];
}

export function useCoverageCheck() {
  const coverage = useCheckOnlineCoverage();
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const verify = (pin: LngLat, onCovered: () => void) => {
    if (coverage.isPending) return;
    coverage.mutate(pin, {
      onSuccess: (result) => {
        if (result.covered) {
          setRefusal(null);
          onCovered();
          return;
        }
        setRefusal({ pin, reason: result.reason });
      },
      onError: (error) => {
        logger.warn('Online coverage check failed, continuing', { error: String(error) });
        setRefusal(null);
        onCovered();
      },
    });
  };

  const refusalAt = (pin: LngLat | null) =>
    refusal !== null && pin !== null && isSamePin(refusal.pin, pin) ? refusal.reason : null;

  return { verify, refusalAt, isChecking: coverage.isPending };
}
