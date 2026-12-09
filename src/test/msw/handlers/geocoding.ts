import { http, HttpResponse } from 'msw';
import { env } from '@/config/env';

const PHOTON_URL = env.photonUrl;

type PhotonPlace = {
  osmId: number;
  street: string;
  housenumber: string;
  city: string;
  position: [number, number];
};

export const PARIS_STREET: PhotonPlace = {
  osmId: 101,
  street: 'Strada Paris',
  housenumber: '3',
  city: 'Timișoara',
  position: [21.22571, 45.75372],
};

export const VICTORIEI_STREET: PhotonPlace = {
  osmId: 102,
  street: 'Calea Victoriei',
  housenumber: '12',
  city: 'București',
  position: [26.0963, 44.4355],
};

export function photonFeature(place: PhotonPlace) {
  return {
    properties: {
      osm_id: place.osmId,
      osm_type: 'N',
      countrycode: 'RO',
      street: place.street,
      housenumber: place.housenumber,
      city: place.city,
    },
    geometry: { coordinates: place.position },
  };
}

function photonSearchResponse(places: readonly PhotonPlace[]) {
  return http.get(`${PHOTON_URL}/api/`, () =>
    HttpResponse.json({ features: places.map(photonFeature) }),
  );
}

export function photonReverseResponse(place: PhotonPlace | null) {
  return http.get(`${PHOTON_URL}/reverse`, () =>
    HttpResponse.json({ features: place ? [photonFeature(place)] : [] }),
  );
}

export function photonReverseFailure() {
  return http.get(`${PHOTON_URL}/reverse`, () => new HttpResponse(null, { status: 503 }));
}

export const geocodingHandlers = [
  photonSearchResponse([PARIS_STREET]),
  photonReverseResponse(PARIS_STREET),
];
