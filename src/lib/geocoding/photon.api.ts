import { z } from 'zod';
import { env } from '@/config/env';
import { AppError } from '@/lib/errors';
import type { LngLat } from './lng-lat';
import { toAddressMatch, withoutRepeatedPlaces, type AddressMatch } from './address-match';

const PHOTON_URL = env.photonUrl;
const ROMANIA_BBOX = '20.2,43.6,29.75,48.3';
const SEARCH_LIMIT = 12;
const SUGGESTION_LIMIT = 6;
const TIMEOUT_ERROR_NAME = 'TimeoutError';
export const PHOTON_TIMEOUT_MS = 7000;

const photonFeatureSchema = z.object({
  properties: z.object({
    osm_id: z.number(),
    osm_type: z.string(),
    countrycode: z.string().optional(),
    name: z.string().optional(),
    street: z.string().optional(),
    housenumber: z.string().optional(),
    district: z.string().optional(),
    locality: z.string().optional(),
    city: z.string().optional(),
    county: z.string().optional(),
  }),
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
});

const photonResponseSchema = z.object({ features: z.array(photonFeatureSchema) });

export type PhotonFeature = z.infer<typeof photonFeatureSchema>;

async function fetchPhoton(url: URL, signal: AbortSignal | undefined): Promise<unknown> {
  const controller = new AbortController();
  const timeoutReason = new DOMException('Photon request timed out', TIMEOUT_ERROR_NAME);
  const timer = setTimeout(() => {
    controller.abort(timeoutReason);
  }, PHOTON_TIMEOUT_MS);
  const abortWithCaller = () => {
    controller.abort(signal?.reason);
  };
  if (signal?.aborted) {
    abortWithCaller();
  } else {
    signal?.addEventListener('abort', abortWithCaller, { once: true });
  }
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new AppError('unknown', `Photon answered ${String(response.status)}`);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    const hasTimedOut = controller.signal.reason === timeoutReason;
    const message = hasTimedOut ? 'Photon request timed out' : 'Photon request failed';
    throw new AppError('network', message, { cause: error });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortWithCaller);
  }
}

export function isPhotonTimeout(error: unknown): boolean {
  return (
    error instanceof AppError &&
    error.cause instanceof DOMException &&
    error.cause.name === TIMEOUT_ERROR_NAME
  );
}

async function readPhoton(url: URL, signal: AbortSignal | undefined) {
  const parsed = photonResponseSchema.safeParse(await fetchPhoton(url, signal));
  if (!parsed.success) {
    throw new AppError('unknown', 'Photon response does not match its schema', {
      cause: parsed.error,
    });
  }
  return parsed.data.features.filter((feature) => feature.properties.countrycode === 'RO');
}

export async function searchAddresses(
  query: string,
  signal?: AbortSignal,
): Promise<AddressMatch[]> {
  const url = new URL('/api/', PHOTON_URL);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(SEARCH_LIMIT));
  url.searchParams.set('bbox', ROMANIA_BBOX);
  const features = await readPhoton(url, signal);
  return withoutRepeatedPlaces(features.map(toAddressMatch)).slice(0, SUGGESTION_LIMIT);
}

export async function reverseGeocode(
  position: LngLat,
  signal?: AbortSignal,
): Promise<AddressMatch | null> {
  const url = new URL('/reverse', PHOTON_URL);
  url.searchParams.set('lon', String(position[0]));
  url.searchParams.set('lat', String(position[1]));
  url.searchParams.set('limit', '1');
  const [feature] = await readPhoton(url, signal);
  return feature ? toAddressMatch(feature) : null;
}
