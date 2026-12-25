import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/features/auth';
import { i18n } from '@/i18n/i18n';
import {
  hidesOrderedNotice,
  setOrderAccount,
  subscribeToOrderNotices,
  subscribeToOrderScreens,
} from '../order-request';

const NOTICE = { duration: 10_000, closeButton: true };

const ACTION_BELOW_TEXT = {
  toast: 'grid! grid-cols-[auto_1fr_auto]',
  closeButton: 'col-start-3 row-start-1',
  actionButton: 'col-start-2 row-start-2 justify-self-start',
};

export function OrderMessages() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id ?? null;

  useEffect(() => {
    const open = new Map<string, string>();
    const close = (toastId: string) => {
      open.delete(toastId);
      toast.dismiss(toastId);
    };
    setOrderAccount(userId);
    const stopNotices = subscribeToOrderNotices(({ kind, reportId }) => {
      const id = `${kind}-${reportId}`;
      open.set(id, reportId);
      if (kind === 'repeated') {
        toast.info(i18n.t('smartCheck:check.done.alreadyOrdered'), { ...NOTICE, id });
        return;
      }
      toast.success(i18n.t('smartCheck:check.ordered.message'), {
        ...NOTICE,
        id,
        classNames: ACTION_BELOW_TEXT,
        action: {
          label: i18n.t('smartCheck:check.ordered.action'),
          onClick: () => {
            void navigate({ to: '/account/reports' });
          },
        },
      });
    });
    const stopScreens = subscribeToOrderScreens((screen) => {
      open.forEach((reportId, toastId) => {
        if (toastId.startsWith('ordered') && hidesOrderedNotice(screen, reportId)) {
          close(toastId);
        }
      });
    });
    return () => {
      stopNotices();
      stopScreens();
      open.forEach((_reportId, toastId) => {
        close(toastId);
      });
    };
  }, [userId, navigate]);

  return null;
}
