import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth';
import { formatDateTime } from '@/i18n/format';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  AlertDialogDescription,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ownerCheckOptions } from '../api/owner-check.queries';
import { setListingSmartCheck, type ListingSmartCheck } from '../api/listing-smart-check.api';
import { smartCheckQueries } from '@/features/smart-check';
import { listingQueries } from '../api/listings.queries';
import { favoriteQueries } from '../api/favorites.queries';
import { myListingQueries } from '../api/my-listings.queries';

export function OwnerCheckDialog({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation(['myListings', 'common']);
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button size="sm" className="min-h-11" variant="outlineInfo">
          {t('common:brand.smartcheck')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('common:brand.smartcheck')}</AlertDialogTitle>
          <AlertDialogDescription>{title}</AlertDialogDescription>
        </AlertDialogHeader>
        {open && user ? <OwnerPanel key={user.id} ownerId={user.id} id={id} /> : null}
        <AlertDialogCancel>{t('common:actions.close')}</AlertDialogCancel>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function OwnerPanel({ ownerId, id }: { ownerId: string; id: string }) {
  const { t } = useTranslation('myListings');
  const access = useQuery(smartCheckQueries.unlimitedAccess(ownerId));
  const options = ownerCheckOptions(ownerId, id);
  const query = useQuery(options);
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (selection: { reportId: string; updatedAt: string } | null) =>
      setListingSmartCheck(id, selection),
    meta: { silent: true },
    onSettled: async () => {
      await Promise.all(
        [
          options.queryKey,
          listingQueries.all(),
          favoriteQueries.lists(),
          myListingQueries.lists(),
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
  const data = query.data;
  if (query.isError) return <p role="alert">{t('marker.unavailable')}</p>;
  if (!data) return <p role="status">{t('marker.loading')}</p>;
  return (
    <div className="flex flex-col gap-3 text-body-sm">
      <p className="font-bold">
        {data.street_label}, {data.city}
      </p>
      <p>{t('marker.private')}</p>
      {data.has_smart_check ? (
        <>
          <p role="status">{t('marker.visible')}</p>
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(null)}
          >
            {t('marker.remove')}
          </Button>
        </>
      ) : (
        <>
          {data.reports.length ? (
            <ReportChoice
              key={data.updated_at + String(mutation.submittedAt)}
              reports={data.reports}
              pending={mutation.isPending || query.isFetching}
              publish={(reportId) => mutation.mutate({ reportId, updatedAt: data.updated_at })}
            />
          ) : (
            <p>{t(access.data === false ? 'marker.restricted' : 'marker.empty')}</p>
          )}
          {access.data === true ? (
            <Button variant="outlineInfo" asChild>
              <Link to="/check" search={{ listing: id }}>
                {t('marker.location')}
              </Link>
            </Button>
          ) : null}
        </>
      )}
      {mutation.isError ? <p role="alert">{t('marker.retry')}</p> : null}
      {mutation.isSuccess && !data.has_smart_check ? (
        <p role="status">{t('marker.removed')}</p>
      ) : null}
    </div>
  );
}

function ReportChoice({
  reports,
  publish,
  pending,
}: {
  reports: ListingSmartCheck['reports'];
  publish: (id: string) => void;
  pending: boolean;
}) {
  const { t } = useTranslation('myListings');
  const [selected, select] = useState('');
  const [consent, setConsent] = useState(false);
  const checkbox = useId();
  return (
    <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 font-bold">{t('marker.choose')}</legend>
      {reports.map((report) => (
        <label
          key={report.id}
          className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3"
        >
          <input
            type="radio"
            name="report"
            value={report.id}
            checked={selected === report.id}
            onChange={() => {
              select(report.id);
              setConsent(false);
            }}
          />
          #{report.number} · {formatDateTime(report.generated_at)}
        </label>
      ))}
      <label htmlFor={checkbox} className="flex items-start gap-2">
        <Checkbox
          className="mt-1"
          id={checkbox}
          disabled={!selected || pending}
          checked={consent}
          onCheckedChange={(v) => setConsent(v === true)}
        />
        {t('marker.consent')}
      </label>
      <Button
        variant="info"
        disabled={!consent || pending || !reports.some((r) => r.id === selected)}
        onClick={() => publish(selected)}
      >
        {t('marker.publish')}
      </Button>
    </fieldset>
  );
}
