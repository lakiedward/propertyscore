import { closeOrder, sendOrderOnce } from './order-request';

function recorder() {
  const requestIds: string[] = [];
  return {
    requestIds,
    succeed: (requestId: string) => {
      requestIds.push(requestId);
      return Promise.resolve(requestId);
    },
    fail: (requestId: string) => {
      requestIds.push(requestId);
      return Promise.reject(new Error('Failed to fetch'));
    },
  };
}

describe('sendOrderOnce', () => {
  it('gives two simultaneous attempts of one order the same request', async () => {
    const { requestIds, succeed } = recorder();
    const order = { address: 'Strada Simultan 1' };

    await Promise.all([sendOrderOnce(order, succeed), sendOrderOnce({ ...order }, succeed)]);

    expect(new Set(requestIds).size).toBe(1);
  });

  it('keeps the request for a retry after a failure, even with another order in between', async () => {
    const { requestIds, succeed, fail } = recorder();
    const order = { address: 'Strada Reluare 1' };

    await expect(sendOrderOnce(order, fail)).rejects.toThrow();
    await sendOrderOnce({ address: 'Strada Alta 2' }, succeed);
    await sendOrderOnce(order, succeed);

    expect(requestIds[2]).toBe(requestIds[0]);
    expect(requestIds[1]).not.toBe(requestIds[0]);
  });

  it('keeps the request until the buyer has seen the report', async () => {
    const { requestIds, succeed } = recorder();
    const order = { address: 'Strada Nevazuta 1' };

    await sendOrderOnce(order, succeed);
    await sendOrderOnce(order, succeed);

    expect(new Set(requestIds).size).toBe(1);
  });

  it('starts a new request when the same address is ordered again on purpose', async () => {
    const { requestIds, succeed } = recorder();
    const order = { address: 'Strada Intentionat 1' };

    await sendOrderOnce(order, succeed);
    closeOrder(order);
    await sendOrderOnce(order, succeed);

    expect(new Set(requestIds).size).toBe(2);
  });
});
