import type { Database, Enums } from '@/lib/supabase/database.types';
import type { NullableColumns } from '@/lib/supabase/nullable-columns';

export type InspectionStatus = Enums<'inspection_status'>;

export const ACCESS_TAGS = ['intercom', 'parking', 'pet', 'key_at_doorman'] as const;

export type AccessTag = (typeof ACCESS_TAGS)[number];

export const AGENDA_DAYS = ['today', 'tomorrow', 'week'] as const;

export type AgendaDay = (typeof AGENDA_DAYS)[number];

export type AgendaRange = { from: string; to: string };

type AgendaRow = Database['public']['Functions']['inspector_agenda']['Returns'][number];

type NullableAgendaColumn =
  | 'access_name'
  | 'access_phone'
  | 'access_notes'
  | 'area_m2'
  | 'floor'
  | 'building_floors'
  | 'year_built'
  | 'latitude'
  | 'longitude'
  | 'submitted_at'
  | 'changes_requested_at'
  | 'access_reported_at'
  | 'access_reason';

export type AgendaInspection = NullableColumns<AgendaRow, NullableAgendaColumn>;

type Functions = Database['public']['Functions'];

export type BookableProperty = NullableColumns<
  Functions['my_bookable_properties']['Returns'][number],
  | 'property_id'
  | 'listing_id'
  | 'area_m2'
  | 'building_floors'
  | 'floor'
  | 'last_inspection_at'
  | 'latitude'
  | 'longitude'
  | 'listing_currency'
  | 'listing_price'
  | 'listing_status'
  | 'listing_transaction'
  | 'photo_path'
  | 'rooms'
  | 'year_built'
>;

export type InspectionCity = Functions['inspection_cities']['Returns'][number];

export type SlotCount = Functions['inspection_slots']['Returns'][number];

export type PropertyType = Enums<'listing_property_type'>;

export type AccessMode = Enums<'inspection_access_mode'>;

export type PaymentMethod = Enums<'inspection_payment_method'>;

export type BookingRequest = {
  propertyId: string | null;
  listingId: string | null;
  addressText: string;
  cityId: string;
  latitude: number;
  longitude: number;
  propertyType: PropertyType;
  areaM2: number;
  yearBuilt: number | null;
  floor: number | null;
  buildingFloors: number | null;
  startsAt: string;
  accessMode: AccessMode;
  accessName: string | null;
  accessPhone: string | null;
  accessTags: readonly AccessTag[];
  accessNotes: string | null;
  paymentMethod: PaymentMethod;
};

export type MyInspection = NullableColumns<
  Functions['my_inspections']['Returns'][number],
  | 'access_name'
  | 'access_phone'
  | 'access_notes'
  | 'area_m2'
  | 'floor'
  | 'building_floors'
  | 'inspector_name'
  | 'assigned_at'
  | 'cancelled_at'
  | 'reschedule_until'
  | 'reschedule_blocked_by'
  | 'visit_notice'
  | 'is_notice_open'
  | 'choose_by'
  | 'previous_no_access_at'
>;

export type InspectionEvent = NullableColumns<
  Functions['inspection_history']['Returns'][number],
  'actor_name'
>;

export const APPOINTMENT_MODES = ['details', 'reschedule', 'missed'] as const;

export type AppointmentMode = (typeof APPOINTMENT_MODES)[number];

export type AdminInspection = NullableColumns<
  Functions['admin_inspections']['Returns'][number],
  | 'access_name'
  | 'access_phone'
  | 'access_notes'
  | 'area_m2'
  | 'floor'
  | 'building_floors'
  | 'inspector_id'
  | 'inspector_name'
  | 'client_name'
  | 'client_phone'
>;

export type AdminInspector = NullableColumns<
  Functions['admin_inspectors']['Returns'][number],
  'full_name' | 'phone'
>;

export const SCHEDULE_TABS = ['calendar', 'missed', 'cancelled', 'availability'] as const;

export type ScheduleTab = (typeof SCHEDULE_TABS)[number];

export type VisitOutcome = Enums<'visit_outcome'>;

type NullableMarkColumn =
  | 'arrival_recorded_at'
  | 'arrived_at'
  | 'call_times'
  | 'access_reported_at'
  | 'access_reason'
  | 'told_by'
  | 'access_note';

export type MissedInspection = NullableColumns<
  Functions['admin_missed_inspections']['Returns'][number],
  | NullableMarkColumn
  | 'access_name'
  | 'access_phone'
  | 'client_name'
  | 'client_phone'
  | 'former_inspector_name'
  | 'inspector_id'
  | 'inspector_name'
  | 'is_late_arrival'
  | 'previous_no_access_at'
  | 'reported_by_name'
>;

export type AwaitingInspection = NullableColumns<
  Functions['admin_awaiting_inspections']['Returns'][number],
  | 'choose_by'
  | 'client_name'
  | 'client_phone'
  | 'decided_by_name'
  | 'informed_at'
  | 'inspector_name'
  | 'is_informed_by_phone'
  | 'reason'
>;

export type VisitDecision = NullableColumns<
  Functions['admin_visit_outcomes']['Returns'][number],
  | NullableMarkColumn
  | 'decided_by_name'
  | 'informed_at'
  | 'inspector_name'
  | 'late_agreed_start'
  | 'late_call_at'
  | 'reason'
>;

export type VisitMark = Pick<VisitDecision, NullableMarkColumn>;

export type DecisionChoice = {
  outcome: VisitOutcome;
  reason: string;
  lateCallAt: string | null;
  lateAgreedStart: string | null;
};

export type CancelledInspection = NullableColumns<
  Functions['admin_cancelled_inspections']['Returns'][number],
  | 'cancel_reason'
  | 'cancelled_by_name'
  | 'client_name'
  | 'client_phone'
  | 'inspector_name'
  | 'inspector_phone'
  | 'started_at'
>;

export type StartedWork = { answers: number; files: number };

export const SCHEDULE_VIEWS = ['day', 'week'] as const;

export type ScheduleView = (typeof SCHEDULE_VIEWS)[number];

export type WorkingRange = {
  inspector_id: string;
  weekday: number;
  starts_at: string;
  ends_at: string;
};

export type InspectorBlock = {
  inspector_id: string;
  starts_at: string;
  ends_at: string;
};
