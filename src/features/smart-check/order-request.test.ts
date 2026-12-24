import {
  getRepeatedReport,
  leaveOrder,
  openOrderScreen,
  receiveReport,
  sendOrder,
  setOrderAccount,
  startOrder,
  subscribeToOrderNotices,
  type OrderNotice,
} from './order-request';

const REPORT = 'report-1';

function deferred() {
  let resolve: (reportId: string) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<string>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function send(order: unknown) {
  const attempt = startOrder(order);
  const answer = deferred();
  const result = sendOrder(attempt, () => answer.promise);
  return { attempt, answer, result };
}

async function lose({ answer, result }: ReturnType<typeof send>) {
  answer.reject(new Error('Failed to fetch'));
  await expect(result).rejects.toThrow('Failed to fetch');
}

describe('order requests', () => {
  let notices: OrderNotice[] = [];
  let order: { address: string };
  const cleanups: (() => void)[] = [];

  function show(...screen: Parameters<typeof openOrderScreen>) {
    const close = openOrderScreen(...screen);
    cleanups.push(close);
    return close;
  }

  beforeEach(() => {
    notices = [];
    order = { address: crypto.randomUUID() };
    setOrderAccount(crypto.randomUUID());
    cleanups.push(subscribeToOrderNotices((notice) => notices.push(notice)));
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => {
      cleanup();
    });
  });

  it('gives every attempt of one order the same request until its report is received', async () => {
    const first = send(order);
    const second = send({ ...order });
    expect(second.attempt.record.requestId).toBe(first.attempt.record.requestId);

    await lose(first);
    const retry = send(order);
    expect(retry.attempt.record.requestId).toBe(first.attempt.record.requestId);
    expect(send({ address: 'other' }).attempt.record.requestId).not.toBe(
      first.attempt.record.requestId,
    );

    receiveReport(retry.attempt, REPORT);
    expect(send(order).attempt.record.requestId).not.toBe(first.attempt.record.requestId);
  });

  it('announces an order whose buyer left before the answer came', async () => {
    const { attempt, answer, result } = send(order);
    leaveOrder(attempt);
    expect(notices).toEqual([]);

    answer.resolve(REPORT);
    await result;

    expect(notices).toEqual([{ kind: 'ordered', reportId: REPORT }]);
  });

  it('announces an answered order when the buyer leaves before the report opens', async () => {
    const { attempt, answer, result } = send(order);
    answer.resolve(REPORT);
    await result;
    expect(notices).toEqual([]);

    leaveOrder(attempt);

    expect(notices).toEqual([{ kind: 'ordered', reportId: REPORT }]);
  });

  it.each([
    ['My reports', { name: 'reports' }, false],
    ['any waiting screen', { name: 'generating', reportId: 'report-2' }, false],
    ['that report', { name: 'report', reportId: REPORT }, false],
    ['another report', { name: 'report', reportId: 'report-2' }, true],
  ] as const)('decides on %s whether to announce the order', async (_, screen, isAnnounced) => {
    const { attempt, answer, result } = send(order);
    leaveOrder(attempt);
    show(screen);

    answer.resolve(REPORT);
    await result;

    expect(notices).toHaveLength(isAnnounced ? 1 : 0);
  });

  it('says nothing about an order that failed or was refused after the buyer left', async () => {
    const sent = send(order);
    leaveOrder(sent.attempt);

    await lose(sent);

    expect(notices).toEqual([]);
  });

  it('marks the report as already ordered when the first send was confirmed', async () => {
    const first = send(order);
    leaveOrder(first.attempt);
    const second = send(order);
    first.answer.resolve(REPORT);
    await first.result;
    expect(notices).toEqual([]);

    second.answer.resolve(REPORT);
    await second.result;
    receiveReport(second.attempt, REPORT);

    expect(getRepeatedReport()).toBe(REPORT);
    expect(notices).toEqual([]);
  });

  it('does not claim a repeat when the first answer was lost', async () => {
    const first = send(order);
    leaveOrder(first.attempt);
    await lose(first);

    receiveReport(send(order).attempt, REPORT);

    expect(getRepeatedReport()).toBeNull();
  });

  it('marks the repeat later when the second send answers first', async () => {
    const first = send(order);
    leaveOrder(first.attempt);
    receiveReport(send(order).attempt, REPORT);
    expect(getRepeatedReport()).toBeNull();
    show({ name: 'generating', reportId: REPORT });

    first.answer.resolve(REPORT);
    await first.result;

    expect(getRepeatedReport()).toBe(REPORT);
  });

  it('announces the late repeat over the open report', async () => {
    const first = send(order);
    leaveOrder(first.attempt);
    receiveReport(send(order).attempt, REPORT);
    show({ name: 'report', reportId: REPORT });

    first.answer.resolve(REPORT);
    await first.result;

    expect(notices).toEqual([{ kind: 'repeated', reportId: REPORT }]);
  });

  it('stays silent when the buyer left the repeated report before the first answer', async () => {
    const first = send(order);
    leaveOrder(first.attempt);
    receiveReport(send(order).attempt, REPORT);
    show({ name: 'generating', reportId: REPORT })();

    first.answer.resolve(REPORT);
    await first.result;

    expect(getRepeatedReport()).toBeNull();
    expect(notices).toEqual([]);
  });

  it('forgets the repeat once its waiting screen closes', async () => {
    const first = send(order);
    leaveOrder(first.attempt);
    first.answer.resolve(REPORT);
    await first.result;
    receiveReport(send(order).attempt, REPORT);

    show({ name: 'generating', reportId: REPORT })();
    await Promise.resolve();

    expect(getRepeatedReport()).toBeNull();
  });

  it('never sends a waiting order after the account changed, even back', async () => {
    setOrderAccount('buyer');
    const attempt = startOrder(order);
    setOrderAccount('someone-else');
    setOrderAccount('buyer');
    const sendRequest = vi.fn(() => Promise.resolve(REPORT));

    await expect(sendOrder(attempt, sendRequest)).rejects.toThrow('The account changed');

    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('keeps an order already sent to itself after the account changed', async () => {
    setOrderAccount('buyer');
    const { attempt, answer, result } = send(order);
    leaveOrder(attempt);
    setOrderAccount('someone-else');
    answer.resolve(REPORT);
    await result;
    expect(notices).toEqual([]);
    expect(startOrder(order).record.requestId).not.toBe(attempt.record.requestId);

    setOrderAccount('buyer');
    const again = send(order);
    receiveReport(again.attempt, REPORT);

    expect(again.attempt.record.requestId).toBe(attempt.record.requestId);
    expect(getRepeatedReport()).toBeNull();
  });
});
