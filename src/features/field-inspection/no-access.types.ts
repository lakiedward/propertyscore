import { Constants, type Enums } from '@/lib/supabase/database.types';

export type NoAccessReason = Enums<'no_access_reason'>;

export const NO_ACCESS_REASONS = Constants.public.Enums.no_access_reason;

export const TOLD_BY = ['client', 'other'] as const;

export type ToldBy = (typeof TOLD_BY)[number];

export const NO_ACCESS_NOTE_MAX = 300;

export const MAX_RECORDED_CALLS = 20;

export const EXPECTED_CALLS = 2;

export type UnsentCall = {
  at: string;
  known: readonly string[];
  isUnsure: boolean;
};

export type NoAccessForm = {
  reason: NoAccessReason | null;
  toldBy: ToldBy | null;
  arrivalTime: string | null;
  note: string;
};

export type DoorRecords = {
  arrivedAt: string | null;
  calls: readonly UnsentCall[];
};

export function isNoAccessReason(value: string | null): value is NoAccessReason {
  return NO_ACCESS_REASONS.some((reason) => reason === value);
}
