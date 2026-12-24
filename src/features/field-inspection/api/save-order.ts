const TAB_ID = crypto.randomUUID();

let lastSequence = 0;

export function nextSaveOrder() {
  lastSequence += 1;
  return { tabId: TAB_ID, sequence: lastSequence };
}
