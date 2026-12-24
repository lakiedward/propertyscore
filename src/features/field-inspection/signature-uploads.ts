import { z } from 'zod';

const pathsSchema = z.array(z.string());

function storageKey(inspectionId: string) {
  return `ps-signature-uploads-${inspectionId}`;
}

export function signatureUploads(inspectionId: string): string[] {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(storageKey(inspectionId)) ?? '[]',
    );
    return pathsSchema.catch([]).parse(stored);
  } catch {
    return [];
  }
}

export function rememberSignatureUpload(inspectionId: string, path: string) {
  try {
    window.localStorage.setItem(
      storageKey(inspectionId),
      JSON.stringify([...signatureUploads(inspectionId), path]),
    );
  } catch {
    return;
  }
}

export function forgetSignatureUploads(inspectionId: string) {
  try {
    window.localStorage.removeItem(storageKey(inspectionId));
  } catch {
    return;
  }
}
