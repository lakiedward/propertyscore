import { z } from 'zod';
import type { checkSearchSchema } from '@/features/smart-check';
import { AppError, type AppErrorReason } from '@/lib/errors';
import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';

const listingSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  street_label: z.string(),
  city: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  updated_at: z.iso.datetime({ offset: true }),
  has_smart_check: z.boolean(),
  reports: z.array(
    z.object({ id: z.uuid(), number: z.number(), generated_at: z.iso.datetime({ offset: true }) }),
  ),
});

export type ListingSmartCheck = z.infer<typeof listingSchema>;

type ListingOrder = Pick<
  z.infer<typeof checkSearchSchema>,
  'rooms' | 'area' | 'floor' | 'floors' | 'elevator' | 'year'
> & { locale: string };

const reasons = new Map<string, AppErrorReason>([
  ['address_invalid', 'address_invalid'],
  ['location_invalid', 'location_invalid'],
  ['outside_coverage', 'smartCheckOutsideCoverage'],
  ['no_ready_snapshot', 'no_ready_snapshot'],
  ['payment_required', 'payment_required'],
]);

export async function getListingSmartCheck(listingId: string): Promise<ListingSmartCheck> {
  const { data, error } = await supabase.rpc('get_listing_smart_check', {
    p_listing_id: listingId,
  });
  if (error) throw toAppError(error);
  return listingSchema.parse(data);
}

export async function setListingSmartCheck(
  listingId: string,
  selection: { reportId: string; updatedAt: string } | null,
): Promise<void> {
  const { error } = await supabase.rpc('set_listing_smart_check', {
    p_listing_id: listingId,
    p_publish_existence: selection !== null,
    p_report_id: selection?.reportId,
    p_listing_updated_at: selection?.updatedAt,
  });
  if (error?.message === 'confirmation_unavailable')
    throw new AppError('conflict', error.message, { cause: error });
  if (error) throw toAppError(error);
}

export async function createListingOnlineReport(
  listingId: string,
  updatedAt: string,
  order: ListingOrder,
  requestId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('create_listing_online_report', {
    p_listing_id: listingId,
    p_listing_updated_at: updatedAt,
    p_locale: order.locale,
    p_declared_rooms: order.rooms,
    p_declared_area_m2: order.area,
    p_declared_floor: order.floor,
    p_declared_building_floors: order.floors,
    p_declared_has_elevator: order.elevator === undefined ? undefined : order.elevator === 'yes',
    p_declared_construction_year: order.year,
    p_request_id: requestId,
  });
  if (error?.message === 'listing_changed')
    throw new AppError('conflict', error.message, { cause: error });
  if (error) throw toAppError(error, reasons);
  return data;
}
