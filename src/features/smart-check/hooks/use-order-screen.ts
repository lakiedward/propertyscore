import { useEffect } from 'react';
import { openOrderScreen, type OrderScreen } from '../order-request';

export function useOrderScreen(name: OrderScreen['name'], reportId = '') {
  useEffect(
    () => openOrderScreen(name === 'reports' ? { name } : { name, reportId }),
    [name, reportId],
  );
}
