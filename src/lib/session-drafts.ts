const PRIVATE_DRAFT_PREFIX = 'private-draft:';

export function privateDraftKey(name: string) {
  return `${PRIVATE_DRAFT_PREFIX}${name}`;
}

export function clearPrivateDrafts() {
  try {
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith(PRIVATE_DRAFT_PREFIX))
      .forEach((key) => {
        window.sessionStorage.removeItem(key);
      });
  } catch {
    return;
  }
}
