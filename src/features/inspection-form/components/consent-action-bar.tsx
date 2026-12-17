import { PencilIcon, SaveIcon, UploadIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ConsentActionBarProps = {
  isDraft: boolean;
  isHidden: boolean;
  isSaving: boolean;
  isPublishing: boolean;
  isCreating: boolean;
  onDiscard: () => void;
  onSave: () => void;
  onPublish: () => void;
  onCreateDraft: () => void;
};

export function ConsentActionBar({
  isDraft,
  isHidden,
  isSaving,
  isPublishing,
  isCreating,
  onDiscard,
  onSave,
  onPublish,
  onCreateDraft,
}: ConsentActionBarProps) {
  const { t } = useTranslation('inspectionForm');

  return (
    <div
      className={cn(
        'flex flex-wrap justify-end gap-2 max-md:flex-col-reverse',
        isHidden && 'hidden',
      )}
    >
      {isDraft ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="md"
            className="max-md:h-control max-md:w-full"
            onClick={onDiscard}
          >
            {t('consent.discard')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="md"
            className="max-md:h-control max-md:w-full"
            disabled={isSaving}
            aria-busy={isSaving}
            onClick={onSave}
          >
            <SaveIcon aria-hidden />
            {isSaving ? t('consent.saving') : t('consent.save')}
          </Button>
          <Button
            type="button"
            size="md"
            className="max-md:h-control max-md:w-full"
            disabled={isPublishing}
            aria-busy={isPublishing}
            onClick={onPublish}
          >
            <UploadIcon aria-hidden />
            {isPublishing ? t('consent.publishing') : t('consent.publish')}
          </Button>
        </>
      ) : (
        <Button
          type="button"
          size="md"
          className="max-md:h-control max-md:w-full"
          disabled={isCreating}
          onClick={onCreateDraft}
        >
          <PencilIcon aria-hidden />
          {t('consent.createDraft')}
        </Button>
      )}
    </div>
  );
}
