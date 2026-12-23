import { EllipsisIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/features/auth';
import type { StaffUser } from '../staff.types';
import type { UserDialogKind } from './user-dialog.types';

type UserActionsProps = {
  user: StaffUser;
  name: string;
  onAction: (kind: UserDialogKind) => void;
};

export function UserActions({ user, name, onAction }: UserActionsProps) {
  const { t } = useTranslation('staff');
  const { user: currentUser } = useAuth();
  const isAdmin = user.roles.includes('admin');
  const canBlock = !isAdmin && user.user_id !== currentUser?.id;
  const isInspector = user.roles.includes('inspector');
  const canMakeAdmin = !isAdmin && !isInspector && !user.is_blocked;

  if (isAdmin) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="touch-target"
          aria-label={t('users.actions.menu', { name })}
        >
          <EllipsisIcon aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={() => {
            onAction('city');
          }}
        >
          {t(isInspector ? 'users.actions.changeCity' : 'users.actions.makeInspector')}
        </DropdownMenuItem>
        {isInspector ? (
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              onAction('remove');
            }}
          >
            {t('users.actions.removeInspector')}
          </DropdownMenuItem>
        ) : null}
        {canMakeAdmin ? (
          <DropdownMenuItem
            onSelect={() => {
              onAction('admin');
            }}
          >
            {t('users.actions.makeAdmin')}
          </DropdownMenuItem>
        ) : null}
        {canBlock ? (
          <>
            <DropdownMenuSeparator />
            {user.is_blocked ? (
              <DropdownMenuItem
                onSelect={() => {
                  onAction('unblock');
                }}
              >
                {t('users.actions.unblock')}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  onAction('block');
                }}
              >
                {t('users.actions.block')}
              </DropdownMenuItem>
            )}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
