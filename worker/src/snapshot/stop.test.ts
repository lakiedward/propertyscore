import { describe, expect, it, vi } from 'vitest';

import { cancelOnStop, throwIfStopped } from './stop.ts';

function pendingQuery() {
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<string>((_resolve, rejectQuery) => {
    reject = rejectQuery;
  });
  const cancel = vi.fn(() => {
    reject(new Error('canceling statement due to user request'));
  });
  return Object.assign(promise, { cancel });
}

describe('throwIfStopped', () => {
  it('throws snapshot_interrupted only once the signal fired', () => {
    const controller = new AbortController();
    expect(() => {
      throwIfStopped(controller.signal);
    }).not.toThrow();
    expect(() => {
      throwIfStopped(undefined);
    }).not.toThrow();
    controller.abort();
    expect(() => {
      throwIfStopped(controller.signal);
    }).toThrow(expect.objectContaining({ code: 'snapshot_interrupted' }));
  });
});

describe('cancelOnStop', () => {
  it('cancels the running statement when the stop signal fires', async () => {
    const controller = new AbortController();
    const query = pendingQuery();
    const running = cancelOnStop(query, controller.signal);
    controller.abort();
    await expect(running).rejects.toThrow('canceling statement');
    expect(query.cancel).toHaveBeenCalledOnce();
  });

  it('leaves a finished statement alone', async () => {
    const controller = new AbortController();
    const query = Object.assign(Promise.resolve('done'), { cancel: vi.fn() });
    await expect(cancelOnStop(query, controller.signal)).resolves.toBe('done');
    controller.abort();
    expect(query.cancel).not.toHaveBeenCalled();
  });
});
