const requestIds = new Map<string, string>();

export async function sendOrderOnce<TResult>(
  order: unknown,
  send: (requestId: string) => Promise<TResult>,
): Promise<TResult> {
  const key = JSON.stringify(order);
  const requestId = requestIds.get(key) ?? crypto.randomUUID();
  requestIds.set(key, requestId);
  const result = await send(requestId);
  requestIds.delete(key);
  return result;
}
