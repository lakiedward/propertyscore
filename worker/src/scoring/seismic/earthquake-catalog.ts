import { mapWithConcurrency } from '../../lib/concurrency.ts';
import { WorkerError, errorCode } from '../../lib/errors.ts';
import type { Logger } from '../../lib/logger.ts';
import {
  EARTHQUAKE_QUERY,
  VRANCEA_QUERY,
  listedNearby,
  listedVrancea,
  nearestLocality,
  needsLocality,
  parseEmscEvents,
  parseUsgsEvents,
  type CatalogueEvent,
} from './earthquakes.ts';

const USGS_QUERY_URL = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
const EMSC_QUERY_URL = 'https://www.seismicportal.eu/fdsnws/event/1/query';
const USGS_PLACES_URL = 'https://earthquake.usgs.gov/ws/geoserve/places.json';
const LOCALITY_RADIUS_KM = 50;
const LOCALITY_CANDIDATES = 5;
const LOCALITY_CONCURRENCY = 4;
const LOCALITY_BUDGET_MS = 3_000;
const LOCALITY_PAUSE_MS = 10 * 60 * 1000;
const RESPONSE_TIMEOUT_MS = 30_000;
const KM_PER_DEGREE = 111.195;
const QUERY_MARGIN_KM = 5;
const USER_AGENT = 'PropertyScore/1.0 (+https://propertyscore.ro)';
const VRANCEA_CACHE_MS = 24 * 60 * 60 * 1000;

type Fetch = typeof fetch;

type EarthquakeQuery = { longitude: number; latitude: number };

type CatalogueKey = CatalogueEvent['catalogue'];

export type EarthquakeCatalogOptions = {
  fetch?: Fetch;
  now?: () => Date;
  logger?: Logger;
};

export type EarthquakeCatalog = {
  near: (query: EarthquakeQuery) => Promise<{
    usgs: CatalogueEvent[];
    emsc: CatalogueEvent[];
    failed: { catalogue: CatalogueKey; error: unknown }[];
  }>;
  vrancea: () => Promise<{ events: CatalogueEvent[]; retrievedAt: Date }>;
};

const COORDINATE_DECIMALS = 3;

function coordinate(value: number): string {
  return value.toFixed(COORDINATE_DECIMALS);
}

function usgsUrl({ longitude, latitude }: EarthquakeQuery): string {
  const params = new URLSearchParams({
    format: 'geojson',
    latitude: coordinate(latitude),
    longitude: coordinate(longitude),
    maxradiuskm: String(EARTHQUAKE_QUERY.radiusKm + QUERY_MARGIN_KM),
    minmagnitude: String(EARTHQUAKE_QUERY.minMagnitude),
    starttime: `${String(EARTHQUAKE_QUERY.startYear)}-01-01`,
    eventtype: 'earthquake',
    orderby: 'time-asc',
  });
  return `${USGS_QUERY_URL}?${params.toString()}`;
}

function emscUrl({ longitude, latitude }: EarthquakeQuery): string {
  const params = new URLSearchParams({
    format: 'json',
    lat: coordinate(latitude),
    lon: coordinate(longitude),
    maxradius: ((EARTHQUAKE_QUERY.radiusKm + QUERY_MARGIN_KM) / KM_PER_DEGREE).toFixed(3),
    minmag: String(EARTHQUAKE_QUERY.minMagnitude),
    start: `${String(EARTHQUAKE_QUERY.startYear)}-01-01`,
    limit: '5000',
    orderby: 'time-asc',
  });
  return `${EMSC_QUERY_URL}?${params.toString()}`;
}

function vranceaUrl(): string {
  const params = new URLSearchParams({
    format: 'geojson',
    minlatitude: String(VRANCEA_QUERY.minLatitude),
    maxlatitude: String(VRANCEA_QUERY.maxLatitude),
    minlongitude: String(VRANCEA_QUERY.minLongitude),
    maxlongitude: String(VRANCEA_QUERY.maxLongitude),
    mindepth: String(VRANCEA_QUERY.minDepthKm),
    minmagnitude: String(VRANCEA_QUERY.minMagnitude),
    starttime: `${String(VRANCEA_QUERY.startYear)}-01-01`,
    eventtype: 'earthquake',
    orderby: 'time-asc',
  });
  return `${USGS_QUERY_URL}?${params.toString()}`;
}

function placesUrl({ longitude, latitude }: EarthquakeQuery): string {
  const params = new URLSearchParams({
    latitude: coordinate(latitude),
    longitude: coordinate(longitude),
    type: 'geonames',
    limit: String(LOCALITY_CANDIDATES),
    maxradiuskm: String(LOCALITY_RADIUS_KM),
  });
  return `${USGS_PLACES_URL}?${params.toString()}`;
}

async function readJson(
  fetchImpl: Fetch,
  url: string,
  emptyStatus: number | null,
  budget?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, RESPONSE_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: budget ? AbortSignal.any([controller.signal, budget]) : controller.signal,
    });
    if (emptyStatus !== null && response.status === emptyStatus) {
      await response.body?.cancel();
      return { features: [] };
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new WorkerError(
        'earthquake_catalogue_failed',
        `Earthquake catalogue answered ${String(response.status)}: ${new URL(url).host}`,
      );
    }
    return await response.json();
  } catch (error) {
    if (error instanceof WorkerError) throw error;
    throw new WorkerError(
      'earthquake_catalogue_failed',
      `Earthquake catalogue unreachable: ${new URL(url).host}`,
      { cause: error },
    );
  } finally {
    clearTimeout(timer);
  }
}

export function createEarthquakeCatalog({
  fetch: fetchImpl = fetch,
  now = () => new Date(),
  logger,
}: EarthquakeCatalogOptions = {}): EarthquakeCatalog {
  let vranceaCache: { events: CatalogueEvent[]; retrievedAt: Date } | null = null;
  const localities = new Map<string, string | null>();
  let localitiesPausedUntil = 0;

  function localitiesPaused(): boolean {
    return now().getTime() < localitiesPausedUntil;
  }

  function pauseLocalities(): void {
    localitiesPausedUntil = now().getTime() + LOCALITY_PAUSE_MS;
  }

  async function locality(event: CatalogueEvent, budget: AbortSignal): Promise<string | null> {
    const url = placesUrl(event);
    const known = localities.get(url);
    if (known !== undefined) return known;
    if (budget.aborted || localitiesPaused()) return null;
    try {
      const body = await readJson(fetchImpl, url, null, budget);
      const name = nearestLocality(body, event.place);
      localities.set(url, name);
      return name;
    } catch (error) {
      if (!localitiesPaused()) {
        pauseLocalities();
        logger?.warn('earthquake locality lookup paused', {
          code: errorCode(error),
          pause_s: LOCALITY_PAUSE_MS / 1000,
        });
      }
      return null;
    }
  }

  async function usgsCatalogue(url: string): Promise<CatalogueEvent[]> {
    try {
      return parseUsgsEvents(await readJson(fetchImpl, url, null));
    } catch (error) {
      pauseLocalities();
      throw error;
    }
  }

  async function locate(
    events: CatalogueEvent[],
    listed: readonly CatalogueEvent[],
  ): Promise<CatalogueEvent[]> {
    const shown = new Set(listed.filter(needsLocality));
    if (shown.size === 0) return events;
    const budget = new AbortController();
    const timer = setTimeout(() => {
      budget.abort();
    }, LOCALITY_BUDGET_MS);
    try {
      return await mapWithConcurrency(events, LOCALITY_CONCURRENCY, async (event) =>
        shown.has(event) ? { ...event, place: await locality(event, budget.signal) } : event,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    vrancea: async () => {
      const at = now();
      if (
        vranceaCache === null ||
        at.getTime() - vranceaCache.retrievedAt.getTime() >= VRANCEA_CACHE_MS
      )
        vranceaCache = { events: await usgsCatalogue(vranceaUrl()), retrievedAt: at };
      const { events, retrievedAt } = vranceaCache;
      return { events: await locate(events, listedVrancea(events)), retrievedAt };
    },
    near: async (query) => {
      const [usgs, emsc] = await Promise.allSettled([
        usgsCatalogue(usgsUrl(query)),
        readJson(fetchImpl, emscUrl(query), 204).then(parseEmscEvents),
      ]);
      if (usgs.status === 'rejected' && emsc.status === 'rejected') throw usgs.reason;
      const failed = [
        ...(usgs.status === 'rejected'
          ? [{ catalogue: 'usgs' as const, error: usgs.reason as unknown }]
          : []),
        ...(emsc.status === 'rejected'
          ? [{ catalogue: 'emsc' as const, error: emsc.reason as unknown }]
          : []),
      ];
      const usgsEvents = usgs.status === 'fulfilled' ? usgs.value : [];
      const emscEvents = emsc.status === 'fulfilled' ? emsc.value : [];
      const listed = listedNearby({ ...query, usgs: usgsEvents, emsc: emscEvents });
      const located = await locate([...usgsEvents, ...emscEvents], listed);
      return {
        usgs: located.slice(0, usgsEvents.length),
        emsc: located.slice(usgsEvents.length),
        failed,
      };
    },
  };
}
