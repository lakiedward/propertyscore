import { useEffect, useRef, useState } from 'react';
import type { LngLat } from '@/lib/geocoding/lng-lat';
import { logger } from '@/lib/logger';
import type { CoverageRefusal } from '../api/smart-check.api';
import { useCheckOnlineCoverage } from '../api/smart-check.queries';

type Refusal = { pin: LngLat; reason: CoverageRefusal };

type CheckedLocation = { address: string; pin: LngLat | null };

function isSamePin(left: LngLat, right: LngLat) {
  return left[0] === right[0] && left[1] === right[1];
}

function isSameLocation(left: CheckedLocation, right: CheckedLocation) {
  if (left.address !== right.address) return false;
  if (left.pin === null || right.pin === null) return left.pin === right.pin;
  return isSamePin(left.pin, right.pin);
}

export function useCoverageCheck(location: CheckedLocation) {
  const coverage = useCheckOnlineCoverage();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const latest = useRef(location);

  useEffect(() => {
    latest.current = location;
  });

  const verify = (pin: LngLat, onCovered: () => void) => {
    if (coverage.isPending) return;
    const asked = latest.current;
    const isStale = () => !isSameLocation(asked, latest.current);
    coverage.mutate(pin, {
      onSuccess: (result) => {
        if (isStale()) return;
        if (result.covered) {
          setRefusal(null);
          onCovered();
          return;
        }
        setRefusal({ pin, reason: result.reason });
      },
      onError: (error) => {
        if (isStale()) return;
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
