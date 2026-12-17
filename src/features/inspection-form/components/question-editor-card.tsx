import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  EllipsisIcon,
  FolderInputIcon,
  Trash2Icon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LOCALES } from '@/i18n/i18n';
import { localizedText } from '@/i18n/localized';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { BottomSheet } from '@/components/layout/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { MENU_ITEM_CLASS } from '@/components/ui/menu-classes';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useValidationMessage } from '@/i18n/validation';
import { BELOW_LG_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import {
  useMoveFormQuestion,
  useRemoveFormQuestion,
  useReorderFormQuestions,
  useUpdateFormQuestion,
} from '../api/inspection-form.queries';
import { questionSchema, type QuestionValues } from '../inspection-form.schemas';
import {
  REQUIRED_MEDIA,
  type FormCategory,
  type FormQuestion,
  type QuestionPatch,
} from '../inspection-form.types';
import { moveItem } from '../inspection-form.utils';
import { GrowingTextInput } from './growing-text-input';
import { WeightInput } from './weight-input';

const [, ENGLISH] = SUPPORTED_LOCALES;

type QuestionEditorCardProps = {
  question: FormQuestion & { number: string };
  siblings: readonly FormQuestion[];
  index: number;
  categories: readonly FormCategory[];
  isEditable: boolean;
};

export function QuestionEditorCard({
  question,
  siblings,
  index,
  categories,
  isEditable,
}: QuestionEditorCardProps) {
  const { t, i18n } = useTranslation('inspectionForm');
  const validationMessage = useValidationMessage();
  const baseId = useId();
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [isOpen, setIsOpen] = useState(true);
  const isNarrow = useMediaQuery(BELOW_LG_QUERY);
  const updateQuestion = useUpdateFormQuestion();
  const reorderQuestions = useReorderFormQuestions();
  const moveQuestion = useMoveFormQuestion();
  const removeQuestion = useRemoveFormQuestion();
  const form = useForm<QuestionValues>({
    resolver: zodResolver(questionSchema),
    values: {
      textRo: question.text_ro,
      textEn: question.text_en,
      requiredMedia: question.required_media,
      weight: String(question.weight),
    },
    resetOptions: { keepDirtyValues: true },
  });
  const [textRo, textEn] = useWatch({ control: form.control, name: ['textRo', 'textEn'] });

  const save = (patch: QuestionPatch) => {
    void form.handleSubmit(() => {
      updateQuestion.mutate({ questionId: question.id, patch });
    })();
  };

  const reorder = (offset: -1 | 1) => {
    reorderQuestions.mutate({
      categoryId: question.category_id,
      questionIds: moveItem(siblings, index, offset).map((item) => item.id),
    });
  };

  const otherCategories = categories.filter((category) => category.id !== question.category_id);

  const move = (categoryId: string) => {
    moveQuestion.mutate({ questionId: question.id, categoryId });
  };

  const number = (
    <strong
      id={`${baseId}-number`}
      className="text-caption font-bold text-muted-foreground tabular-nums"
    >
      {t('form.question.number', { number: question.number })}
    </strong>
  );

  return (
    <Collapsible asChild open={!isNarrow || isOpen} onOpenChange={setIsOpen}>
      <article
        aria-labelledby={`${baseId}-number`}
        className="flex flex-col gap-2.5 rounded-lg border border-card bg-card px-4.5 py-4 shadow-card-soft max-lg:rounded-none max-lg:border-0 max-lg:p-0 max-lg:shadow-none"
      >
        <div className="flex items-center justify-between gap-2">
          {isNarrow ? (
            <CollapsibleTrigger className="flex min-h-touch min-w-0 flex-1 items-center gap-2 rounded-md text-left focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none">
              <span className="flex min-w-0 flex-1 flex-col">
                {number}
                {isOpen ? null : (
                  <span className="truncate text-small text-foreground">{textRo}</span>
                )}
              </span>
              <ChevronDownIcon
                aria-hidden
                className={cn(
                  'size-5 shrink-0 text-brand transition-transform duration-(--duration-fast)',
                  isOpen && 'rotate-180',
                )}
              />
            </CollapsibleTrigger>
          ) : (
            number
          )}
          <span className="flex items-center gap-2">
            {textRo.trim() === '' ? (
              <span className="text-meta font-extrabold text-warning">
                {t('form.question.missingRo')}
              </span>
            ) : null}
            {textEn.trim() === '' ? (
              <span className="text-meta font-extrabold text-warning">
                {t('form.question.missingEn')}
              </span>
            ) : null}
            {isEditable ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('form.question.actions', { number: question.number })}
                  >
                    <EllipsisIcon aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    disabled={index === 0}
                    onSelect={() => {
                      reorder(-1);
                    }}
                  >
                    <ArrowUpIcon aria-hidden />
                    {t('form.question.moveUp')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === siblings.length - 1}
                    onSelect={() => {
                      reorder(1);
                    }}
                  >
                    <ArrowDownIcon aria-hidden />
                    {t('form.question.moveDown')}
                  </DropdownMenuItem>
                  {isNarrow ? (
                    <DropdownMenuItem
                      disabled={otherCategories.length === 0}
                      onSelect={() => {
                        setIsMoveOpen(true);
                      }}
                    >
                      <FolderInputIcon aria-hidden />
                      {t('form.question.moveTo')}
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <FolderInputIcon aria-hidden />
                        {t('form.question.moveTo')}
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {otherCategories.map((category) => (
                          <DropdownMenuItem
                            key={category.id}
                            onSelect={() => {
                              move(category.id);
                            }}
                          >
                            {localizedText(category.name_ro, category.name_en, i18n.language)}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      setIsRemoveOpen(true);
                    }}
                  >
                    <Trash2Icon aria-hidden />
                    {t('form.question.remove')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </span>
        </div>
        <CollapsibleContent className="flex flex-col gap-2.5">
          <Controller
            name="textRo"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${baseId}-ro`}>{t('form.question.textRo')}</FieldLabel>
                <GrowingTextInput
                  {...field}
                  id={`${baseId}-ro`}
                  placeholder={t('form.question.textRoPlaceholder')}
                  disabled={!isEditable}
                  aria-invalid={fieldState.invalid}
                  onBlur={() => {
                    field.onBlur();
                    if (field.value !== question.text_ro) {
                      save({ text_ro: field.value });
                    }
                  }}
                />
                <FieldError>{validationMessage(fieldState.error?.message)}</FieldError>
              </Field>
            )}
          />
          <Controller
            name="textEn"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${baseId}-en`}>{t('form.question.textEn')}</FieldLabel>
                <GrowingTextInput
                  {...field}
                  id={`${baseId}-en`}
                  lang={ENGLISH}
                  placeholder={t('form.question.textEnPlaceholder')}
                  disabled={!isEditable}
                  aria-invalid={fieldState.invalid}
                  onBlur={() => {
                    field.onBlur();
                    if (field.value !== question.text_en) {
                      save({ text_en: field.value });
                    }
                  }}
                />
                <FieldError>{validationMessage(fieldState.error?.message)}</FieldError>
              </Field>
            )}
          />
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3 max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_8rem] max-lg:gap-x-3 md:max-lg:grid-cols-[minmax(0,1fr)_12rem]">
            <Controller
              name="requiredMedia"
              control={form.control}
              render={({ field }) => (
                <Field className="w-full max-w-60 max-lg:max-w-none">
                  <FieldLabel htmlFor={`${baseId}-media`}>{t('form.question.media')}</FieldLabel>
                  <Select
                    value={field.value}
                    disabled={!isEditable}
                    onValueChange={(value) => {
                      const media = REQUIRED_MEDIA.find((option) => option === value);
                      if (media) {
                        field.onChange(media);
                        save({ required_media: media });
                      }
                    }}
                  >
                    <SelectTrigger id={`${baseId}-media`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {REQUIRED_MEDIA.map((media) => (
                        <SelectItem key={media} value={media}>
                          {t(`form.question.mediaOptions.${media}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />
            <Controller
              name="weight"
              control={form.control}
              render={({ field }) => (
                <WeightInput
                  id={`${baseId}-weight`}
                  label={t('form.question.weight')}
                  value={field.value}
                  isEditable={isEditable}
                  isLabelVisible
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  onCommit={(weight) => {
                    form.resetField('weight', { defaultValue: String(weight) });
                    if (weight !== question.weight) {
                      save({ weight });
                    }
                  }}
                />
              )}
            />
          </div>
        </CollapsibleContent>
        {isEditable && isNarrow ? (
          <BottomSheet
            isOpen={isMoveOpen}
            onOpenChange={setIsMoveOpen}
            title={t('form.question.moveToTitle', { number: question.number })}
          >
            <ul className="flex flex-col gap-0.5 p-2">
              {otherCategories.map((category) => (
                <li key={category.id}>
                  <button
                    type="button"
                    className={cn(MENU_ITEM_CLASS, 'text-left hover:bg-accent')}
                    onClick={() => {
                      setIsMoveOpen(false);
                      move(category.id);
                    }}
                  >
                    {localizedText(category.name_ro, category.name_en, i18n.language)}
                  </button>
                </li>
              ))}
            </ul>
          </BottomSheet>
        ) : null}
        {isEditable ? (
          <ConfirmDialog
            isOpen={isRemoveOpen}
            onOpenChange={setIsRemoveOpen}
            tone="destructive"
            title={t('form.question.removeTitle', { number: question.number })}
            description={t('form.question.removeDescription')}
            confirmLabel={t('form.question.removeConfirm')}
            pendingLabel={t('form.question.removing')}
            isPending={removeQuestion.isPending}
            onConfirm={() => {
              removeQuestion.mutate(question.id, {
                onSuccess: () => {
                  setIsRemoveOpen(false);
                },
              });
            }}
          />
        ) : null}
      </article>
    </Collapsible>
  );
}
