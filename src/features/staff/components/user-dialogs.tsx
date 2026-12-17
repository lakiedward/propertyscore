import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { useMakeAdmin, useRemoveInspector, useUnblockUser } from '../api/staff.queries';
import { BlockUserDialog } from './block-user-dialog';
import { InspectorCityDialog } from './inspector-city-dialog';
import type { UserDialogKind, UserDialogTarget } from './user-dialog.types';

type UserDialogsProps = {
  target: UserDialogTarget | null;
  onTargetChange: (target: UserDialogTarget | null) => void;
};

export function UserDialogs({ target, onTargetChange }: UserDialogsProps) {
  const { t } = useTranslation('staff');
  const removeInspector = useRemoveInspector();
  const unblockUser = useUnblockUser();
  const makeAdmin = useMakeAdmin();

  if (!target) {
    return null;
  }

  const { user, kind } = target;
  const name = user.full_name ?? t('users.unnamed');

  const openChangeFor = (dialogKind: UserDialogKind) => (isOpen: boolean) => {
    onTargetChange(isOpen ? { user, kind: dialogKind } : null);
  };

  const close = () => {
    onTargetChange(null);
  };

  return (
    <>
      <InspectorCityDialog
        userId={user.user_id}
        name={name}
        cityId={user.inspector_city_id}
        isOpen={kind === 'city'}
        onOpenChange={openChangeFor('city')}
      />
      <ConfirmDialog
        isOpen={kind === 'remove'}
        onOpenChange={openChangeFor('remove')}
        tone="destructive"
        title={t('users.removeDialog.title')}
        description={t('users.removeDialog.description', { name })}
        confirmLabel={t('users.removeDialog.confirm')}
        pendingLabel={t('users.removeDialog.pending')}
        isPending={removeInspector.isPending}
        onConfirm={() => {
          removeInspector.mutate(user.user_id, {
            onSuccess: () => {
              toast.success(t('users.removeDialog.done', { name }));
              close();
            },
          });
        }}
      />
      <ConfirmDialog
        isOpen={kind === 'admin'}
        onOpenChange={openChangeFor('admin')}
        title={t('users.adminDialog.title', { name })}
        description={t('users.adminDialog.description')}
        confirmLabel={t('users.adminDialog.confirm')}
        pendingLabel={t('users.adminDialog.pending')}
        isPending={makeAdmin.isPending}
        onConfirm={() => {
          makeAdmin.mutate(user.user_id, {
            onSuccess: () => {
              toast.success(t('users.adminDialog.done', { name }));
              close();
            },
          });
        }}
      />
      <BlockUserDialog
        userId={user.user_id}
        name={name}
        isOpen={kind === 'block'}
        onOpenChange={openChangeFor('block')}
      />
      <ConfirmDialog
        isOpen={kind === 'unblock'}
        onOpenChange={openChangeFor('unblock')}
        title={t('users.unblockDialog.title', { name })}
        description={t('users.unblockDialog.description')}
        confirmLabel={t('users.unblockDialog.confirm')}
        pendingLabel={t('users.unblockDialog.pending')}
        isPending={unblockUser.isPending}
        onConfirm={() => {
          unblockUser.mutate(user.user_id, {
            onSuccess: () => {
              toast.success(t('users.unblockDialog.done', { name }));
              close();
            },
          });
        }}
      />
    </>
  );
}
