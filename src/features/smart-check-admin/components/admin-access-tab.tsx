import { useQuery } from '@tanstack/react-query';
import { CircleAlertIcon, UserMinusIcon, UserPlusIcon } from 'lucide-react';
import { useId, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { EmptyState } from '@/components/layout/empty-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useErrorMessage } from '@/i18n/error-message';
import { formatDate } from '@/i18n/format';
import { smartCheckAdminQueries, useSetUnlimitedAccess } from '../api/smart-check-admin.queries';
import type { UnlimitedAccount } from '../smart-check-admin.types';

const DATE_FORMAT = { day: 'numeric', month: 'short', year: 'numeric' } as const;

export function AdminAccessTab() {
  const { t } = useTranslation('staff');
  const titleId = useId();
  const accounts = useQuery(smartCheckAdminQueries.access());

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-lg border border-card bg-card p-5 shadow-card-soft"
    >
      <div>
        <h2 id={titleId} className="text-title-3xs leading-snug font-bold">
          {t('smartCheck.access.title')}
        </h2>
        <p className="text-meta text-muted-foreground">{t('smartCheck.access.hint')}</p>
      </div>
      <GrantAccessForm />
      {accounts.isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : accounts.isError && !accounts.data ? (
        <EmptyState kind="error" title={t('smartCheck.access.error')} />
      ) : accounts.data.length === 0 ? (
        <EmptyState title={t('smartCheck.access.empty')} />
      ) : (
        <ul aria-label={t('smartCheck.access.listLabel')} className="flex flex-col">
          {accounts.data.map((account) => (
            <AccessRow key={account.user_id} account={account} />
          ))}
        </ul>
      )}
    </section>
  );
}

function GrantAccessForm() {
  const { t } = useTranslation('staff');
  const errorMessage = useErrorMessage();
  const emailId = useId();
  const [email, setEmail] = useState('');
  const [grantedEmail, setGrantedEmail] = useState<string | null>(null);
  const grant = useSetUnlimitedAccess();

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = email.trim();
    if (!value) {
      return;
    }
    setGrantedEmail(null);
    grant.mutate(
      { email: value, isUnlimited: true },
      {
        onSuccess: () => {
          setGrantedEmail(value);
          setEmail('');
        },
      },
    );
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
      <label htmlFor={emailId} className="text-small font-semibold">
        {t('smartCheck.access.grant.label')}
      </label>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Input
          id={emailId}
          type="email"
          required
          autoComplete="off"
          value={email}
          placeholder={t('smartCheck.access.grant.placeholder')}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          className="h-10 min-w-0 flex-1 text-body-sm"
        />
        <Button
          type="submit"
          size="md"
          disabled={grant.isPending}
          aria-busy={grant.isPending}
          className="touch-target"
        >
          <UserPlusIcon aria-hidden />
          {t('smartCheck.access.grant.action')}
        </Button>
      </div>
      {grant.isError ? (
        <Alert tone="error">
          <CircleAlertIcon aria-hidden />
          <AlertDescription>{errorMessage(grant.error)}</AlertDescription>
        </Alert>
      ) : null}
      {grantedEmail === null ? null : (
        <p role="status" className="text-small font-semibold text-success">
          {t('smartCheck.access.grant.done', { email: grantedEmail })}
        </p>
      )}
    </form>
  );
}

function AccessRow({ account }: { account: UnlimitedAccount }) {
  const { t } = useTranslation('staff');
  const errorMessage = useErrorMessage();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const revoke = useSetUnlimitedAccess();
  const email = account.email ?? '';
  const name = account.full_name ?? email;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col">
        <strong className="truncate text-body-sm">{name}</strong>
        <span className="truncate text-meta text-muted-foreground">
          {email} ·{' '}
          {t('smartCheck.access.granted', { date: formatDate(account.granted_at, DATE_FORMAT) })}
        </span>
      </div>
      {email ? (
        <ConfirmDialog
          isOpen={isConfirmOpen}
          onOpenChange={(isOpen) => {
            setIsConfirmOpen(isOpen);
            if (!isOpen) {
              revoke.reset();
            }
          }}
          trigger={
            <Button
              type="button"
              variant="outline"
              size="md"
              aria-label={t('smartCheck.access.revoke.label', { email })}
            >
              <UserMinusIcon aria-hidden />
              {t('smartCheck.access.revoke.action')}
            </Button>
          }
          tone="destructive"
          title={t('smartCheck.access.revoke.title', { email })}
          description={t('smartCheck.access.revoke.description')}
          confirmLabel={t('smartCheck.access.revoke.confirm')}
          confirmIcon={UserMinusIcon}
          isPending={revoke.isPending}
          onConfirm={() => {
            revoke.reset();
            revoke.mutate(
              { email, isUnlimited: false },
              {
                onSuccess: () => {
                  setIsConfirmOpen(false);
                },
              },
            );
          }}
        >
          {revoke.isError ? (
            <Alert tone="error">
              <CircleAlertIcon aria-hidden />
              <AlertDescription>{errorMessage(revoke.error)}</AlertDescription>
            </Alert>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </li>
  );
}
