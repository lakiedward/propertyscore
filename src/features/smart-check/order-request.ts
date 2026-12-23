const requestIds = new Map<string, string>();

export function sendOrderOnce<TResult>(
  order: unknown,
  send: (requestId: string) => Promise<TResult>,
): Promise<TResult> {
  const key = JSON.stringify(order);
  const requestId = requestIds.get(key) ?? crypto.randomUUID();
  requestIds.set(key, requestId);
  return send(requestId);
}

export function closeOrder(order: unknown) {
  requestIds.delete(JSON.stringify(order));
}
