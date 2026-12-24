import type { LngLat } from '@/components/map/map.config';
import { bucharestDay, bucharestInstant } from '@/lib/bucharest-time';
import { shiftDateKey } from '@/lib/date-keys';
import { findCoveredCity } from '@/lib/geocoding/address-match';
import type { HomeFormValues } from './booking.schemas';
import type { HomeChoice } from './booking.store';
import type {
  AccessTag,
  AgendaDay,
  AgendaInspection,
  AgendaRange,
  BookableProperty,
  InspectionCity,
} from './inspection.types';
import { ACCESS_TAGS } from './inspection.types';

const AGENDA_DAYS_AHEAD = 7;

function dayStartAfter(now: Date, days: number): Date {
  return bucharestInstant(shiftDateKey(bucharestDay(now), days));
}

export function agendaRange(now: Date): AgendaRange {
  return {
    from: dayStartAfter(now, 0).toISOString(),
    to: dayStartAfter(now, AGENDA_DAYS_AHEAD).toISOString(),
  };
}

export function agendaDayBounds(day: AgendaDay, now: Date): { from: Date; to: Date } {
  if (day === 'today') {
    return { from: dayStartAfter(now, 0), to: dayStartAfter(now, 1) };
  }
  if (day === 'tomorrow') {
    return { from: dayStartAfter(now, 1), to: dayStartAfter(now, 2) };
  }
  return { from: dayStartAfter(now, 0), to: dayStartAfter(now, AGENDA_DAYS_AHEAD) };
}

export function inspectionsOn(
  inspections: readonly AgendaInspection[],
  day: AgendaDay,
  now: Date,
): AgendaInspection[] {
  const { from, to } = agendaDayBounds(day, now);
  return inspections.filter((inspection) => {
    const startsAt = new Date(inspection.starts_at);
    return startsAt >= from && startsAt < to;
  });
}

function needsCompletion(inspection: AgendaInspection, now: Date): boolean {
  return (
    inspection.review_status === 'changes_requested' ||
    (inspection.status === 'in_progress' &&
      bucharestDay(new Date(inspection.starts_at)) !== bucharestDay(now))
  );
}

function requestedAtOf(inspection: AgendaInspection): string {
  return inspection.changes_requested_at ?? inspection.starts_at;
}

export function splitAgenda(inspections: readonly AgendaInspection[], now: Date) {
  const pending = inspections.filter((inspection) => needsCompletion(inspection, now));
  return {
    toComplete: [
      ...pending
        .filter((item) => item.review_status === 'changes_requested')
        .toSorted((a, b) => requestedAtOf(a).localeCompare(requestedAtOf(b))),
      ...pending.filter((item) => item.review_status !== 'changes_requested'),
    ],
    byDay: inspections.filter((inspection) => !needsCompletion(inspection, now)),
  };
}

export function nextInspection(
  inspections: readonly AgendaInspection[],
  now: Date,
  after?: Date,
): AgendaInspection | undefined {
  const threshold = after ?? now;
  return inspections.find(
    (inspection) =>
      inspection.status === 'inspector_assigned' &&
      inspection.access_reported_at === null &&
      new Date(inspection.ends_at) > threshold,
  );
}

export function directionsUrl(inspection: AgendaInspection): string {
  const destination =
    inspection.latitude !== null && inspection.longitude !== null
      ? `${String(inspection.latitude)},${String(inspection.longitude)}`
      : `${inspection.address_text}, ${inspection.city_name}`;
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', destination);
  return url.toString();
}

export function phoneHref(phone: string): string {
  return `tel:${phone.replace(/\s/g, '')}`;
}

export function knownAccessTags(tags: readonly string[]): AccessTag[] {
  return ACCESS_TAGS.filter((tag) => tags.includes(tag));
}

export function homeChoiceOf(property: BookableProperty): HomeChoice {
  return property.property_id
    ? { kind: 'property', propertyId: property.property_id, listingId: property.listing_id }
    : { kind: 'listing', listingId: property.listing_id ?? '' };
}

function choiceIds(choice: HomeChoice): { propertyId: string | null; listingId: string | null } {
  if (choice.kind === 'property') {
    return { propertyId: choice.propertyId, listingId: choice.listingId };
  }
  if (choice.kind === 'listing') {
    return { propertyId: null, listingId: choice.listingId };
  }
  return { propertyId: null, listingId: null };
}

export function isSameChoice(choice: HomeChoice | null, property: BookableProperty): boolean {
  if (choice === null) {
    return false;
  }
  const own = homeChoiceOf(property);
  const chosen = choiceIds(choice);
  const expected = choiceIds(own);
  return (
    choice.kind === own.kind &&
    chosen.propertyId === expected.propertyId &&
    chosen.listingId === expected.listingId
  );
}

function optionalNumber(value: number | null): string {
  return value === null ? '' : String(value);
}

type ReportHome = {
  address_text: string;
  latitude: number | null;
  longitude: number | null;
};

export function reportPrefillOf(report: ReportHome): HomeFormValues | null {
  if (report.latitude === null || report.longitude === null) {
    return null;
  }
  return {
    addressText: report.address_text,
    cityId: '',
    pin: { lng: report.longitude, lat: report.latitude },
    propertyType: 'apartment',
    areaM2: '',
    yearBuilt: '',
    floor: '',
    buildingFloors: '',
  };
}

export function homePrefillOf(property: BookableProperty): HomeFormValues {
  return {
    addressText: property.address_text,
    cityId: property.city_id,
    pin:
      property.latitude !== null && property.longitude !== null
        ? { lng: property.longitude, lat: property.latitude }
        : null,
    propertyType: property.property_type,
    areaM2: optionalNumber(property.area_m2),
    yearBuilt: optionalNumber(property.year_built),
    floor: optionalNumber(property.floor),
    buildingFloors: optionalNumber(property.building_floors),
  };
}

export function sortAppointments<Row extends { starts_at: string; status: string }>(
  rows: readonly Row[],
  now: Date,
): Row[] {
  const isUpcoming = (row: Row) =>
    row.status !== 'cancelled' && new Date(row.starts_at).getTime() >= now.getTime();
  const upcoming = rows
    .filter(isUpcoming)
    .sort((first, second) => first.starts_at.localeCompare(second.starts_at));
  const past = rows
    .filter((row) => !isUpcoming(row))
    .sort((first, second) => second.starts_at.localeCompare(first.starts_at));
  return [...upcoming, ...past];
}

export function canChangeAppointment(row: { status: string; starts_at: string }, now: Date) {
  return (
    (row.status === 'scheduled' || row.status === 'inspector_assigned') &&
    new Date(row.starts_at).getTime() > now.getTime()
  );
}

export function currentInspectionOf(
  agenda: readonly AgendaInspection[],
  now: Date,
): AgendaInspection | undefined {
  const today = bucharestDay(now);
  const isToday = (item: AgendaInspection) => bucharestDay(new Date(item.starts_at)) === today;
  const { toComplete } = splitAgenda(agenda, now);
  return (
    agenda.find((item) => item.status === 'in_progress' && isToday(item)) ??
    agenda.find(
      (item) =>
        item.status === 'inspector_assigned' && item.access_reported_at === null && isToday(item),
    ) ??
    toComplete.find((item) => item.status === 'in_progress') ??
    toComplete[0]
  );
}

export function inspectionCityIdAt(pin: LngLat | null, cities: readonly InspectionCity[]): string {
  const covered = pin ? findCoveredCity(pin) : undefined;
  return covered ? (cities.find((city) => city.slug === covered.slug)?.id ?? '') : '';
}
