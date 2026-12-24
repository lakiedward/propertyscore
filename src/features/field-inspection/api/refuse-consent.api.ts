import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';

export async function refuseConsent(input: { inspectionId: string; note: string }) {
  const { error } = await supabase.rpc('refuse_inspection_consent', {
    p_inspection_id: input.inspectionId,
    ...(input.note === '' ? {} : { p_note: input.note }),
  });
  if (error) throw toAppError(error);
}
