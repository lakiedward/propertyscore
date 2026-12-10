import { z } from 'zod';
import type { MapFocus } from '@/components/map/map-canvas';
import type { LngLat } from '@/components/map/map.config';
import { EXPLORER_ALL_ROMANIA, type ExplorerCityId } from '@/config/listings-explorer';

const STORAGE_KEY = 'ps-listings-map-view';

const rememberedViewSchema = z.object({
  city: z.string(),
  position: z.tuple([z.number(), z.number()]),
  zoom: z.number(),
});

export function rememberMapView(
  cityId: ExplorerCityId | undefined,
  position: LngLat,
  zoom: number,
) {
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ city: cityId ?? EXPLORER_ALL_ROMANIA, position, zoom }),
    );
  } catch {
    return;
  }
}

export function readRememberedMapView(
  cityId: ExplorerCityId | undefined,
  requestId: number,
): MapFocus | undefined {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (stored === null) {
      return undefined;
    }
    const parsed = rememberedViewSchema.safeParse(JSON.parse(stored));
    if (!parsed.success || parsed.data.city !== (cityId ?? EXPLORER_ALL_ROMANIA)) {
      return undefined;
    }
    return { position: parsed.data.position, zoom: parsed.data.zoom, requestId };
  } catch {
    return undefined;
  }
}
