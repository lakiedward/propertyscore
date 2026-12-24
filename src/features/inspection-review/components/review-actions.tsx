import { CircleCheckIcon, Undo2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';
import { formatRelative } from '@/i18n/format';
import { isAppError } from '@/lib/errors';
import {
  useApproveInspection,
  useRequestInspectionChanges,
  useWithdrawInspectionChanges,
} from '../api/inspection-review.queries';
import type { InspectionReview, NoteDrafts } from '../inspection-review.types';
import { toNotesPayload } from '../inspection-review.utils';
import { ApproveDialog } from './approve-dialog';
import { InactiveInspectorNotice } from './inactive-inspector-notice';
import { SendBackDialog } from './send-back-dialog';

export type ApproveBlock = 'missing' | 'mediaLoading' | 'mediaFailed';

type ReviewActionsProps = {
  review: InspectionReview['review'];
  drafts: NoteDrafts;
  numbers: ReadonlyMap<string, string>;
  approveBlock: ApproveBlock | null;
  onRetryMedia: () => void;
  onDraftChange: (key: string, text: string) => void;
  onNotesSent: () => void;
};

export function ReviewActions({
  review,
  drafts,
  numbers,
  approveBlock,
  onRetryMedia,
  onDraftChange,
  onNotesSent,
}: ReviewActionsProps) {
  const { t } = useTranslation(['inspectionReview', 'common']);
  const errorMessage = useErrorMessage();
  const [openDialog, setOpenDialog] = useState<'approve' | 'sendBack' | 'withdraw' | null>(null);
  const approve = useApproveInspection();
  const requestChanges = useRequestInspectionChanges();
  const withdraw = useWithdrawInspectionChanges();
  const target = { inspectionId: review.id, reviewVersion: review.review_version };
  const noteCount = toNotesPayload(drafts).length;

  const run = async (action: () => Promise<unknown>, doneMessage: string) => {
    try {
      await action();
    } catch (error) {
      if (isAppError(error) && error.reason === 'inspection_review_changed') {
        setOpenDialog(null);
        toast.error(errorMessage(error));
        return;
      }
      throw error;
    }
    setOpenDialog(null);
    toast.success(doneMessage);
  };

  if (review.review_status === 'approved') {
    return null;
  }

  if (review.review_status === 'changes_requested') {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-small text-muted-foreground">
          {t('withdraw.waiting', {
            when: formatRelative(review.changes_requested_at ?? review.submitted_at),
          })}
        </p>
        {review.is_inspector_active ? null : (
          <InactiveInspectorNotice
            kind={review.missing.length > 0 ? 'reactivateToComplete' : 'withdraw'}
          />
        )}
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => {
            setOpenDialog('withdraw');
          }}
        >
          <Undo2Icon aria-hidden />
          {t('withdraw.action')}
        </Button>
        <ConfirmDialog
          isOpen={openDialog === 'withdraw'}
          onOpenChange={(isOpen) => {
            setOpenDialog(isOpen ? 'withdraw' : null);
          }}
          title={t('withdraw.title')}
          description={t('withdraw.text')}
          confirmLabel={t('withdraw.action')}
          pendingLabel={t('withdraw.pending')}
          isPending={withdraw.isPending}
          onConfirm={() => {
            run(() => withdraw.mutateAsync(target), t('withdraw.done')).catch((error: unknown) => {
              toast.error(errorMessage(error));
            });
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {approveBlock === 'missing' && !review.is_inspector_active ? (
        <InactiveInspectorNotice kind="reactivateToSendBack" />
      ) : approveBlock ? (
        <div role="status" className="flex items-center justify-between gap-2 text-caption">
          <span className="font-bold text-warning">{t(`approve.blocked.${approveBlock}`)}</span>
          {approveBlock === 'mediaFailed' ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="touch-target px-2"
              onClick={onRetryMedia}
            >
              {t('common:actions.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1 lg:gap-2.5">
        <Button
          type="button"
          variant="outline"
          className="w-full px-2 max-[359px]:[&_svg]:hidden"
          onClick={() => {
            setOpenDialog('sendBack');
          }}
        >
          <Undo2Icon aria-hidden />
          {noteCount > 0 ? t('sendBack.actionCount', { count: noteCount }) : t('sendBack.action')}
        </Button>
        <Button
          type="button"
          className="w-full px-2 lg:order-first max-[359px]:[&_svg]:hidden"
          disabled={approveBlock !== null}
          onClick={() => {
            setOpenDialog('approve');
          }}
        >
          <CircleCheckIcon aria-hidden />
          {t('approve.action')}
        </Button>
      </div>
      <SendBackDialog
        isOpen={openDialog === 'sendBack'}
        onOpenChange={(isOpen) => {
          setOpenDialog(isOpen ? 'sendBack' : null);
        }}
        isPending={requestChanges.isPending}
        isInspectorActive={review.is_inspector_active}
        drafts={drafts}
        numbers={numbers}
        onDraftChange={onDraftChange}
        onSend={() =>
          run(
            () =>
              requestChanges.mutateAsync({
                ...target,
                notes: toNotesPayload(drafts),
                onSent: onNotesSent,
              }),
            t('sendBack.done'),
          )
        }
      />
      <ApproveDialog
        isOpen={openDialog === 'approve'}
        onOpenChange={(isOpen) => {
          setOpenDialog(isOpen ? 'approve' : null);
        }}
        isPending={approve.isPending}
        unsentCount={noteCount}
        onApprove={() =>
          run(() => approve.mutateAsync({ ...target, isContentChecked: true }), t('approve.done'))
        }
      />
    </div>
  );
}
