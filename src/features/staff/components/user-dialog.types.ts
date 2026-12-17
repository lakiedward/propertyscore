import type { StaffUser } from '../staff.types';

export type UserDialogKind = 'city' | 'remove' | 'admin' | 'block' | 'unblock';

export type UserDialogTarget = {
  user: StaffUser;
  kind: UserDialogKind;
};
