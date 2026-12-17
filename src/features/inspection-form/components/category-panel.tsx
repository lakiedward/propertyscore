import { getRouteApi } from '@tanstack/react-router';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilIcon,
  PlusIcon,
  ScaleIcon,
  Trash2Icon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizedText } from '@/i18n/localized';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { CategoryIcon } from '@/components/inspection/category-icon';
import { EmptyState } from '@/components/layout/empty-state';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import {
  useAddFormQuestion,
  useRemoveFormCategory,
  useReorderFormCategories,
  useSplitQuestionWeights,
} from '../api/inspection-form.queries';
import type { FormCategory, FormQuestion } from '../inspection-form.types';
import { moveItem, WEIGHT_TOTAL } from '../inspection-form.utils';
import { CategoryDialog } from './category-dialog';
import { CARD_PLAIN_BELOW_LG } from './card-classes';
import { CATEGORY_PANEL_ID } from './category-panel-anchor';
import { QuestionEditorCard } from './question-editor-card';

const route = getRouteApi('/_authenticated/admin/content');

type CategoryPanelProps = {
  versionId: string;
  group: { category: FormCategory; questions: (FormQuestion & { number: string })[] };
  categories: readonly FormCategory[];
  questionWeightSum: number;
  isEditable: boolean;
  isNarrow: boolean;
};

export function CategoryPanel({
  versionId,
  group,
  categories,
  questionWeightSum,
  isEditable,
  isNarrow,
}: CategoryPanelProps) {
  const { t, i18n } = useTranslation('inspectionForm');
  const titleId = useId();
  const navigate = route.useNavigate();
  const [dialog, setDialog] = useState<'edit' | 'remove' | null>(null);
  const reorderCategories = useReorderFormCategories();
  const removeCategory = useRemoveFormCategory();
  const splitWeights = useSplitQuestionWeights();
  const addQuestion = useAddFormQuestion();
  const { category, questions } = group;
  const [isOpen, setIsOpen] = useState(true);
  const [openedForId, setOpenedForId] = useState(category.id);
  if (openedForId !== category.id) {
    setOpenedForId(category.id);
    setIsOpen(true);
  }
  const index = categories.findIndex((item) => item.id === category.id);
  const name = localizedText(category.name_ro, category.name_en, i18n.language);
  const otherName = i18n.language === 'en' ? category.name_ro : category.name_en;
  const isQuestionWeightValid = questionWeightSum === WEIGHT_TOTAL;

  const icon = (
    <span className="grid size-10 shrink-0 place-items-center rounded-thumb bg-surface-alt text-brand">
      <CategoryIcon icon={category.icon} className="size-5" />
    </span>
  );
  const subtitle = (
    <span className="text-small text-muted-foreground">
      {otherName
        ? t('form.category.subtitle', {
            name: otherName,
            weight: t('form.category.weightShare', { weight: category.weight }),
          })
        : t('form.category.weightShare', { weight: category.weight })}
    </span>
  );

  const move = (offset: -1 | 1) => {
    reorderCategories.mutate({
      versionId,
      categoryIds: moveItem(categories, index, offset).map((item) => item.id),
    });
  };

  return (
    <CollapsibleSection asChild isCollapsible={isNarrow} isOpen={isOpen} onOpenChange={setIsOpen}>
      <section
        id={CATEGORY_PANEL_ID}
        aria-labelledby={titleId}
        className="flex min-w-0 flex-col gap-3 max-lg:scroll-mt-24 max-lg:gap-0 max-lg:overflow-hidden max-lg:rounded-lg max-lg:border max-lg:border-card max-lg:bg-card max-lg:shadow-card-soft"
      >
        <div
          className={cn(
            'flex flex-wrap items-center gap-3 px-4 py-3.5 max-lg:px-3',
            CARD_PLAIN_BELOW_LG,
          )}
        >
          {isNarrow ? (
            <h2 className="flex min-w-0 flex-[1_1_200px]">
              <CollapsibleSectionTrigger className="min-w-0 flex-1">
                {icon}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span id={titleId} className="text-base font-extrabold">
                    {name}
                  </span>
                  {subtitle}
                </span>
              </CollapsibleSectionTrigger>
            </h2>
          ) : (
            <>
              {icon}
              <div className="flex min-w-0 flex-[1_1_200px] flex-col">
                <h2 id={titleId} className="text-base font-extrabold">
                  {name}
                </h2>
                {subtitle}
              </div>
            </>
          )}
          {isEditable ? (
            <div className="flex flex-wrap items-center gap-1 max-lg:grid max-lg:basis-full max-lg:grid-cols-2 max-lg:gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="max-lg:hidden"
                aria-label={t('form.category.moveUp')}
                disabled={index <= 0 || reorderCategories.isPending}
                onClick={() => {
                  move(-1);
                }}
              >
                <ArrowUpIcon aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="max-lg:hidden"
                aria-label={t('form.category.moveDown')}
                disabled={index >= categories.length - 1 || reorderCategories.isPending}
                onClick={() => {
                  move(1);
                }}
              >
                <ArrowDownIcon aria-hidden />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-lg:h-control"
                onClick={() => {
                  setDialog('edit');
                }}
              >
                <PencilIcon aria-hidden />
                {t('form.category.edit')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive max-lg:h-control"
                onClick={() => {
                  setDialog('remove');
                }}
              >
                <Trash2Icon aria-hidden />
                {t('form.category.remove')}
              </Button>
            </div>
          ) : null}
        </div>
        <CollapsibleContent className="flex flex-col gap-3 max-lg:border-t max-lg:border-border-subtle max-lg:px-3 max-lg:pt-4 max-lg:pb-3">
          {questions.length > 0 ? (
            <Alert
              tone={isQuestionWeightValid ? 'neutral' : 'warning'}
              className="max-lg:border-0 max-lg:bg-transparent max-lg:p-0 max-lg:has-data-[slot=alert-action]:pr-0"
            >
              <ScaleIcon aria-hidden />
              <AlertTitle className="tabular-nums">
                {t('form.category.questionWeights', { sum: questionWeightSum })}
              </AlertTitle>
              <AlertDescription>{t('form.category.questionWeightsHint')}</AlertDescription>
              {isEditable ? (
                <AlertAction className="max-lg:static max-lg:col-span-2 max-lg:mt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="max-lg:h-control max-lg:w-full"
                    disabled={splitWeights.isPending}
                    aria-busy={splitWeights.isPending}
                    onClick={() => {
                      splitWeights.mutate(category.id);
                    }}
                  >
                    {t('form.category.splitEvenly')}
                  </Button>
                </AlertAction>
              ) : null}
            </Alert>
          ) : null}
          {questions.length === 0 ? (
            <EmptyState
              title={t('form.question.empty.title')}
              description={t('form.question.empty.description')}
            />
          ) : (
            <ol className="flex flex-col gap-3 max-lg:gap-0 max-lg:divide-y max-lg:divide-border-subtle max-lg:border-t max-lg:border-border-subtle">
              {questions.map((question, questionIndex) => (
                <li key={question.id} className="max-lg:py-4">
                  <QuestionEditorCard
                    question={question}
                    siblings={questions}
                    index={questionIndex}
                    categories={categories}
                    isEditable={isEditable}
                    isNarrow={isNarrow}
                  />
                </li>
              ))}
            </ol>
          )}
          {isEditable ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              className="self-start max-lg:self-center"
              disabled={addQuestion.isPending}
              onClick={() => {
                addQuestion.mutate({ categoryId: category.id, requiredMedia: 'none' });
              }}
            >
              <PlusIcon aria-hidden />
              {t('form.question.add')}
            </Button>
          ) : null}
        </CollapsibleContent>
        {isEditable ? (
          <>
            <CategoryDialog
              versionId={versionId}
              category={category}
              isOpen={dialog === 'edit'}
              onOpenChange={(isOpen) => {
                setDialog(isOpen ? 'edit' : null);
              }}
            />
            <ConfirmDialog
              isOpen={dialog === 'remove'}
              onOpenChange={(isOpen) => {
                setDialog(isOpen ? 'remove' : null);
              }}
              tone="destructive"
              title={t('form.category.removeTitle', { name })}
              description={t('form.category.removeDescription', { count: questions.length })}
              confirmLabel={t('form.category.removeConfirm')}
              pendingLabel={t('form.category.removing')}
              isPending={removeCategory.isPending}
              onConfirm={() => {
                removeCategory.mutate(category.id, {
                  onSuccess: () => {
                    setDialog(null);
                    void navigate({
                      search: (previous) => ({ ...previous, category: undefined }),
                      replace: true,
                    });
                  },
                });
              }}
            />
          </>
        ) : null}
      </section>
    </CollapsibleSection>
  );
}
