import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import { inspectionReportSchema } from '../inspection-report.schemas';

const inspectionIdSchema = z.uuid();

export async function getInspectionReport(inspectionId: string) {
  if (!inspectionIdSchema.safeParse(inspectionId).success) {
    throw new AppError('not_found', 'Inspection id is not a uuid');
  }
  const { data, error } = await supabase.rpc('my_inspection_report', {
    p_inspection_id: inspectionId,
  });
  if (error) {
    const appError = toAppError(error);
    throw appError.reason === 'inspection_not_found'
      ? new AppError('not_found', 'Inspection report is not available', { cause: error })
      : appError;
  }
  const parsed = inspectionReportSchema.safeParse(data);
  if (!parsed.success) {
    throw new AppError('unknown', 'Inspection report does not match its schema', {
      cause: parsed.error,
    });
  }
  return parsed.data;
}
