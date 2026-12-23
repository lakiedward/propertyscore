import { ChevronDownIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/feedback/status-pill';
import { InitialsAvatar } from '@/components/layout/initials-avatar';
import { formatDate } from '@/i18n/format';
import { cn } from '@/lib/utils';
import type { StaffUser } from '../staff.types';
import { RoleBadges } from './role-badges';
import { UserActions } from './user-actions';
import type { UserDialogKind } from './user-dialog.types';
import { UserListingsPanel } from './user-listings-panel';

type UserCardProps = {
  user: StaffUser;
  isExpanded: boolean;
  onToggle: () => void;
  onAction: (kind: UserDialogKind) => void;
};

export function UserCard({ user, isExpanded, onToggle, onAction }: UserCardProps) {
  const { t } = useTranslation('staff');
  const name = user.full_name ?? t('users.unnamed');
  const panelId = useId();

  return (
    <li className="flex flex-col">
      <div className="flex items-start gap-1 py-3">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={isExpanded ? panelId : undefined}
          aria-label={t(isExpanded ? 'users.listings.hide' : 'users.listings.show', { name })}
          onClick={onToggle}
          className="flex min-h-touch min-w-0 flex-1 items-start gap-3 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <InitialsAvatar name={name} tone="soft" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-body-sm font-bold">{name}</span>
            <span className="truncate text-small text-muted-foreground">{user.email}</span>
            <span className="truncate text-meta text-muted-foreground tabular-nums">
              {t('users.cardMeta', {
                phone: user.phone ?? t('users.noPhone'),
                created: formatDate(user.created_at),
              })}
            </span>
          </span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              'mt-1.5 size-5 shrink-0 text-brand transition-transform duration-(--duration-fast) ease-standard',
              isExpanded && 'rotate-180',
            )}
          />
        </button>
        <UserActions user={user} name={name} onAction={onAction} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 pb-3 pl-11">
        <RoleBadges user={user} />
        <StatusPill
          shape="tag"
          tone={user.is_blocked ? 'error' : 'success'}
          label={t(user.is_blocked ? 'users.state.blocked' : 'users.state.active')}
        />
        {user.is_blocked && user.block_reason ? (
          <span className="basis-full text-meta text-muted-foreground">{user.block_reason}</span>
        ) : null}
      </div>
      {isExpanded ? (
        <div className="pb-4">
          <UserListingsPanel id={panelId} ownerId={user.user_id} name={name} />
        </div>
      ) : null}
    </li>
  );
}
