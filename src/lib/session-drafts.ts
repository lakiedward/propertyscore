const PRIVATE_DRAFT_PREFIX = 'private-draft:';

export function privateDraftKey(name: string) {
  return `${PRIVATE_DRAFT_PREFIX}${name}`;
}

export function hasPrivateDrafts(): boolean {
  try {
    return Object.keys(window.sessionStorage).some((key) => key.startsWith(PRIVATE_DRAFT_PREFIX));
  } catch {
    return false;
  }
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
