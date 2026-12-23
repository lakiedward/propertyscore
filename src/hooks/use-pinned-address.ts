import { usePrefetchQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { LngLat } from '@/components/map/map.config';
import type { AddressMatch } from '@/lib/geocoding/address-match';
import { geocodingQueries } from '@/lib/geocoding/geocoding.queries';
import { logger } from '@/lib/logger';
import { useAddressSearch } from './use-address-search';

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
  usePrefetchQuery(geocodingQueries.warmUp());
  const [address, setAddressText] = useState(initialAddress);
  const [pin, setPinPosition] = useState(initialPin);
  const [reverseState, setReverseState] = useState<ReverseState>('idle');
  const [focusRequest, setFocusRequest] = useState(0);
  const [isTyping, setIsTyping] = useState(false);
  const requestId = useRef(0);
  const search = useAddressSearch(address, isTyping);

  const cancelReverse = () => {
    requestId.current += 1;
    void queryClient.cancelQueries({ queryKey: geocodingQueries.reverseKey() });
  };

  const setAddress = (next: string) => {
    cancelReverse();
    setIsTyping(true);
    setReverseState('idle');
    setAddressText(next);
    onChange?.({ address: next, pin });
  };

  const chooseMatch = (match: AddressMatch) => {
    cancelReverse();
    setIsTyping(false);
    setReverseState('idle');
    setAddressText(match.label);
    setPinPosition(match.position);
    setFocusRequest((current) => current + 1);
    onChange?.({ address: match.label, pin: match.position });
  };

  const movePin = async (position: LngLat, shouldFocus = false) => {
    cancelReverse();
    const current = requestId.current;
    setIsTyping(false);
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
      if (current !== requestId.current) {
        return;
      }
      logger.warn('Reverse geocoding failed', { error });
      setAddressText('');
      setReverseState('failed');
      onChange?.({ address: '', pin: position });
    }
  };

  return {
    address,
    pin,
    reverseState,
    isResolving: reverseState === 'resolving',
    focusRequest,
    search,
    setAddress,
    chooseMatch,
    movePin,
  };
}

export type PinnedAddress = ReturnType<typeof usePinnedAddress>;
