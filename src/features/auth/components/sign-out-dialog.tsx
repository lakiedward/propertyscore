import { useNavigate, useRouterState } from '@tanstack/react-router';
import { LogOutIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { hasPrivateDrafts } from '@/lib/session-drafts';
import { useSignOut } from '../api/auth.queries';

type SignOutDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

export function SignOutDialog({ isOpen, onOpenChange }: SignOutDialogProps) {
  const { t } = useTranslation('auth');
  const signOut = useSignOut();
  const navigate = useNavigate();
  const isInsideSignedInArea = useRouterState({
    select: (state) => state.matches.some((match) => match.routeId.startsWith('/_authenticated')),
  });

  const handleConfirm = () => {
    const shouldLeaveArea = isInsideSignedInArea;
    signOut.mutate(undefined, {
      onSuccess: () => {
        onOpenChange(false);
        if (shouldLeaveArea) {
          void navigate({ to: '/', replace: true });
        }
      },
    });
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t('signOut.title')}
      description={t(isOpen && hasPrivateDrafts() ? 'signOut.textWithDrafts' : 'signOut.text')}
      confirmLabel={t('signOut.confirm')}
      pendingLabel={t('signOut.pending')}
      tone="destructive"
      confirmIcon={LogOutIcon}
      isPending={signOut.isPending}
      onConfirm={handleConfirm}
    />
  );
}
