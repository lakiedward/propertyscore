import { z } from 'zod';
import { env } from '@/config/env';
import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';

const BUCKET = 'inspection-media';

const fileLinksSchema = z.object({
  links: z.array(
    z.object({
      path: z.string(),
      signedPath: z.string().startsWith(`/storage/v1/object/sign/${BUCKET}/`),
    }),
  ),
});

export function signaturePath(inspectionId: string) {
  return `${inspectionId}/signature/${crypto.randomUUID()}.png`;
}

export function questionMediaPath(inspectionId: string, extension: string) {
  return `${inspectionId}/question/${crypto.randomUUID()}.${extension}`;
}

export function photoThumbPath(photoPath: string): string | null {
  return photoPath.endsWith('.webp') ? photoPath.replace(/\.webp$/u, '-thumb.webp') : null;
}

export function withThumbPaths(paths: readonly string[]): string[] {
  return paths.flatMap((path) => {
    const thumb = photoThumbPath(path);
    return thumb ? [path, thumb] : [path];
  });
}

export async function uploadInspectionFile(path: string, file: Blob, contentType: string) {
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType, upsert: false, cacheControl: '31536000' });
  if (error) throw toAppError(error);
}

export async function removeInspectionFiles(paths: readonly string[]) {
  const { error } = await supabase.storage.from(BUCKET).remove([...paths]);
  if (error) throw toAppError(error);
}

export async function signInspectionFiles(paths: readonly string[]) {
  if (paths.length === 0) {
    return {};
  }
  const response = await supabase.functions.invoke<unknown>('inspection-file-links', {
    body: { paths },
  });
  const error: unknown = response.error;
  if (error) throw toAppError(error);
  const parsed = fileLinksSchema.safeParse(response.data);
  if (!parsed.success) {
    throw new AppError('unknown', 'Inspection file links do not match their schema');
  }
  return Object.fromEntries(
    parsed.data.links.map(({ path, signedPath }) => [
      path,
      new URL(signedPath, env.VITE_SUPABASE_URL).href,
    ]),
  );
}
