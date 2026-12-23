import { ChevronRightIcon } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/feedback/status-pill';
import { InitialsAvatar } from '@/components/layout/initials-avatar';
import { TableCell, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatDate } from '@/i18n/format';
import { cn } from '@/lib/utils';
import type { StaffUser } from '../staff.types';
import { RoleBadges } from './role-badges';
import { UserActions } from './user-actions';
import type { UserDialogKind } from './user-dialog.types';
import { UserListingsPanel } from './user-listings-panel';

const COLUMN_COUNT = 7;

type UserRowProps = {
  user: StaffUser;
  isExpanded: boolean;
  onToggle: () => void;
  onAction: (kind: UserDialogKind) => void;
};

export function UserRow({ user, isExpanded, onToggle, onAction }: UserRowProps) {
  const { t } = useTranslation('staff');
  const name = user.full_name ?? t('users.unnamed');
  const panelId = useId();

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    const target = event.target;
    if (
      !(target instanceof Element) ||
      !event.currentTarget.contains(target) ||
      target.closest('button, a, [role="menuitem"]')
    ) {
      return;
    }
    onToggle();
  };

  return (
    <>
      <TableRow
        className={cn('cursor-pointer border-border-subtle', isExpanded && 'bg-surface-highlight')}
        onClick={handleRowClick}
      >
        <TableCell className="px-5 py-2.5">
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={isExpanded ? panelId : undefined}
            aria-label={t(isExpanded ? 'users.listings.hide' : 'users.listings.show', { name })}
            onClick={onToggle}
            className="touch-target flex min-w-0 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            <ChevronRightIcon
              aria-hidden
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) ease-standard',
                isExpanded && 'rotate-90',
              )}
            />
            <InitialsAvatar name={name} tone="soft" />
            <span className="truncate text-small font-bold">{name}</span>
          </button>
        </TableCell>
        <TableCell className="text-small">{user.email}</TableCell>
        <TableCell className="text-small tabular-nums">
          {user.phone ?? t('users.noPhone')}
        </TableCell>
        <TableCell>
          <span className="flex flex-wrap gap-1">
            <RoleBadges user={user} />
          </span>
        </TableCell>
        <TableCell className="text-small text-muted-foreground">
          {formatDate(user.created_at)}
        </TableCell>
        <TableCell>
          <span className="flex flex-col gap-1">
            <StatusPill
              shape="tag"
              tone={user.is_blocked ? 'error' : 'success'}
              label={t(user.is_blocked ? 'users.state.blocked' : 'users.state.active')}
            />
            {user.is_blocked && user.block_reason ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="max-w-50 truncate text-meta text-muted-foreground">
                    {user.block_reason}
                  </span>
                </TooltipTrigger>
                <TooltipContent>{user.block_reason}</TooltipContent>
              </Tooltip>
            ) : null}
          </span>
        </TableCell>
        <TableCell className="px-5">
          <UserActions user={user} name={name} onAction={onAction} />
        </TableCell>
      </TableRow>
      {isExpanded ? (
        <TableRow className="border-border-subtle hover:bg-transparent">
          <TableCell colSpan={COLUMN_COUNT} className="bg-surface-subtle p-5 whitespace-normal">
            <UserListingsPanel id={panelId} ownerId={user.user_id} name={name} />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}
