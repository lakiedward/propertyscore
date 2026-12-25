import { useEffect, useRef } from 'react';
import { leaveOrder, startOrder, type OrderAttempt } from '../order-request';

export function useOrderAttempt() {
  const attempt = useRef<OrderAttempt>(null);

  useEffect(
    () => () => {
      if (attempt.current) leaveOrder(attempt.current);
    },
    [],
  );

  return (order: unknown) => {
    attempt.current = startOrder(order);
    return attempt.current;
  };
}
