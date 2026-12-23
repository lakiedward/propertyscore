import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { CORS_HEADERS, errorResponse, jsonResponse, logEvent } from '../_shared/http.ts';
import type { InspectionFileLinksResponse } from '../_shared/types.ts';

const MEDIA_BUCKET = 'inspection-media';
const SIGNED_URL_SECONDS = 3600;
const MAX_PATHS = 1000;

const requestSchema = z.object({
  paths: z.array(z.string().min(1).max(300)).min(1).max(MAX_PATHS),
});

const readablePathsSchema = z.array(z.string());

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error('missing_supabase_env');
  return value;
}

function callerClient(authorization: string) {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
}

function secretClient() {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function handle(request: Request, requestId: string) {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (request.method !== 'POST') return errorResponse('method_not_allowed', 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization) return errorResponse('unauthorized', 401);

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse('invalid_request', 400);

  const readable = await callerClient(authorization).rpc('readable_inspection_files', {
    p_paths: parsed.data.paths,
  });
  if (readable.status === 401) return errorResponse('unauthorized', 401);
  if (readable.error?.code === '42501') return errorResponse('forbidden', 403);
  if (readable.error) throw new Error(`readable_files_failed: ${readable.error.code}`);

  const paths = readablePathsSchema.parse(readable.data);
  if (paths.length === 0) return jsonResponse({ links: [] } satisfies InspectionFileLinksResponse);

  const { data, error } = await secretClient()
    .storage.from(MEDIA_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) throw new Error('sign_failed');

  const links = data.flatMap((item) => {
    if (!item.path || !item.signedUrl) return [];
    const url = new URL(item.signedUrl);
    return [{ path: item.path, signedPath: url.pathname + url.search }];
  });
  logEvent(requestId, 'inspection_files_signed', { count: links.length });
  return jsonResponse({ links } satisfies InspectionFileLinksResponse);
}

Deno.serve(async (request) => {
  const requestId = crypto.randomUUID();
  try {
    return await handle(request, requestId);
  } catch (error) {
    logEvent(requestId, 'inspection_files_failed', {
      reason: error instanceof Error ? error.message : 'unknown',
    });
    return errorResponse('internal', 500);
  }
});
