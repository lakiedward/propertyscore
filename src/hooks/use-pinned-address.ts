import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { AddressMatch } from '@/lib/geocoding/address-match';
import { geocodingQueries } from '@/lib/geocoding/geocoding.queries';
import type { LngLat } from '@/lib/geocoding/lng-lat';
import { logger } from '@/lib/logger';

export type ReverseState = 'idle' | 'resolving' | 'notFound' | 'failed';

type PinnedAddressValue = {
  address: string;
  pin: LngLat | null;
};

type UsePinnedAddressOptions = PinnedAddressValue & {
  onChange?: (value: PinnedAddressValue) => void;
};

export function usePinnedAddress({
  address: initialAddress,
  pin: initialPin,
  onChange,
}: UsePinnedAddressOptions) {
  const queryClient = useQueryClient();
  const [address, setAddressText] = useState(initialAddress);
  const [pin, setPinPosition] = useState(initialPin);
  const [reverseState, setReverseState] = useState<ReverseState>('idle');
  const [focusRequest, setFocusRequest] = useState(0);
  const requestId = useRef(0);

  const setAddress = (next: string) => {
    requestId.current += 1;
    setReverseState('idle');
    setAddressText(next);
    onChange?.({ address: next, pin });
  };

  const chooseMatch = (match: AddressMatch) => {
    requestId.current += 1;
    setReverseState('idle');
    setAddressText(match.label);
    setPinPosition(match.position);
    setFocusRequest((current) => current + 1);
    onChange?.({ address: match.label, pin: match.position });
  };

  const movePin = async (position: LngLat, shouldFocus = false) => {
    requestId.current += 1;
    const current = requestId.current;
    setPinPosition(position);
    if (shouldFocus) {
      setFocusRequest((value) => value + 1);
    }
    setReverseState('resolving');
    onChange?.({ address, pin: position });
    try {
      const match = await queryClient.query(geocodingQueries.reverseAddress(position));
      if (current !== requestId.current) {
        return;
      }
      const nextAddress = match?.label ?? '';
      setAddressText(nextAddress);
      setReverseState(match ? 'idle' : 'notFound');
      onChange?.({ address: nextAddress, pin: position });
    } catch (error) {
      logger.warn('Reverse geocoding failed', { error });
      if (current === requestId.current) {
        setAddressText('');
        setReverseState('failed');
        onChange?.({ address: '', pin: position });
      }
    }
  };

  return { address, pin, reverseState, focusRequest, setAddress, chooseMatch, movePin };
}

export type PinnedAddress = ReturnType<typeof usePinnedAddress>;
