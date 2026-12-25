import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { inspectionQueries, type AgendaInspection } from '@/features/inspections';
import { translateError } from '@/i18n/error-message';
import { i18n, type Locale } from '@/i18n/i18n';
import { AppError, isAppError, type AppErrorReason } from '@/lib/errors';
import { scaledWebp } from '@/lib/images';
import {
  HISTORY_PAGE_SIZE,
  PHOTO_MAX_EDGE,
  PHOTO_THUMB_MAX_EDGE,
  type InspectionAccess,
  type InspectionAnswer,
  type InspectionMediaKind,
  type LostChanges,
  type Progress,
  type SendCheck,
  type SendResult,
  type UnsavedAnswers,
  type WorkspaceAnswer,
  type WorkspaceInspection,
  type WorkspaceState,
} from '../field-inspection.types';
import { isSameShownScore } from '../field-inspection.utils';
import { goneReason } from '../gone-text';
import { forgetSignatureUploads, rememberSignatureUpload } from '../signature-uploads';
import {
  getOpenRequest,
  getProgress,
  getVisitOutcome,
  getWorkspace,
  getWorkspaceContent,
  listInspectorHistory,
  registerMedia,
  resubmitInspection,
  saveAnswer,
  startInspection,
  submitInspection,
  unregisterMedia,
} from './field-inspection.api';
import {
  photoThumbPath,
  questionMediaPath,
  removeInspectionFiles,
  signInspectionFiles,
  signaturePath,
  uploadInspectionFile,
  withThumbPaths,
} from './field-inspection.storage';

const FILE_URL_STALE_MS = 1_800_000;

const REQUEST_READ_TIMEOUT_MS = 15_000;

const SAVE_ANSWER_KEY = ['field-inspection', 'save-answer'] as const;

const ADD_MEDIA_KEY = ['field-inspection', 'add-media'] as const;

const REMOVE_MEDIA_KEY = ['field-inspection', 'remove-media'] as const;

const SUBMIT_KEY = ['field-inspection', 'submit'] as const;

export const CLOSED_TOAST_ID = 'inspection-closed';

const OUTCOME_FRESH_MS = 30_000;

const KEPT_ACCESS: InspectionAccess = { isGone: false, hasLostChanges: false };

export function startInspectionKey(inspectionId: string) {
  return ['field-inspection', 'start', inspectionId];
}

export const fieldInspectionQueries = {
  all: () => ['field-inspection'] as const,
  workspace: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'workspace', inspectionId],
      queryFn: async ({ client }) => {
        try {
          const workspace = await getWorkspace(inspectionId);
          updateAccess(client, inspectionId, () => KEPT_ACCESS);
          dropAnswersOfEarlierRequests(client, workspace.inspection);
          return workspace;
        } catch (error) {
          if (isAppError(error) && error.code === 'not_found') {
            if (!isInspectionGone(client, inspectionId)) {
              client.removeQueries({
                queryKey: fieldInspectionQueries.outcome(inspectionId).queryKey,
              });
              dropFromAgenda(client, inspectionId);
              void client.invalidateQueries({ queryKey: inspectionQueries.agendaAll() });
            }
            updateAccess(client, inspectionId, (current) => ({ ...current, isGone: true }));
          }
          throw error;
        }
      },
    }),
  outcome: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'outcome', inspectionId],
      queryFn: async ({ client }) => {
        const outcome = await getVisitOutcome(inspectionId);
        if (outcome === 'assigned') {
          await readAgain(client, inspectionId).catch(() => undefined);
        }
        return outcome;
      },
      networkMode: 'always',
    }),
  progress: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'progress', inspectionId],
      queryFn: () => getProgress(inspectionId),
    }),
  content: (formVersionId: string | null, consentVersionId: string | null) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'content', formVersionId, consentVersionId],
      queryFn: () => getWorkspaceContent(formVersionId, consentVersionId),
      staleTime: 'static',
    }),
  unsavedAnswers: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'unsaved-answers', inspectionId],
      queryFn: (): UnsavedAnswers => ({}),
      initialData: {},
      staleTime: 'static',
      gcTime: Infinity,
    }),
  lostChanges: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'lost-changes', inspectionId],
      queryFn: (): LostChanges => ({}),
      initialData: {},
      staleTime: 'static',
      gcTime: Infinity,
    }),
  access: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'access', inspectionId],
      queryFn: () => KEPT_ACCESS,
      initialData: KEPT_ACCESS,
      staleTime: 'static',
      gcTime: Infinity,
    }),
  history: () =>
    infiniteQueryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'history'],
      queryFn: ({ pageParam }) => listInspectorHistory(pageParam),
      initialPageParam: 0,
      getNextPageParam: (lastPage, pages) =>
        pages.length * HISTORY_PAGE_SIZE < lastPage.total ? pages.length : undefined,
    }),
  photoUrls: (photoPaths: readonly string[]) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'photo-urls', [...photoPaths].sort()],
      queryFn: (): Promise<Partial<Record<string, string>>> =>
        signInspectionFiles(withThumbPaths(photoPaths)),
      staleTime: FILE_URL_STALE_MS,
      placeholderData: keepPreviousData,
    }),
};

function readAgain(queryClient: QueryClient, inspectionId: string) {
  return queryClient.query({
    ...fieldInspectionQueries.workspace(inspectionId),
    staleTime: 0,
    retry: false,
    networkMode: 'always',
  });
}

export function dropFromAgenda(queryClient: QueryClient, inspectionId: string) {
  queryClient.setQueriesData<readonly AgendaInspection[]>(
    { queryKey: inspectionQueries.agendaAll() },
    (visits) => visits?.filter((visit) => visit.id !== inspectionId),
  );
}

function useInvalidateInspection(inspectionId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: fieldInspectionQueries.workspace(inspectionId).queryKey,
      }),
      queryClient.invalidateQueries({
        queryKey: fieldInspectionQueries.progress(inspectionId).queryKey,
      }),
      queryClient.invalidateQueries({ queryKey: inspectionQueries.all() }),
      queryClient.invalidateQueries({ queryKey: fieldInspectionQueries.history().queryKey }),
    ]);
}

function hasReason(error: unknown, reason: AppErrorReason) {
  return isAppError(error) && error.reason === reason;
}

function updateAccess(
  queryClient: QueryClient,
  inspectionId: string,
  update: (current: InspectionAccess) => InspectionAccess,
) {
  queryClient.setQueryData(
    fieldInspectionQueries.access(inspectionId).queryKey,
    (current: InspectionAccess | undefined) => update(current ?? KEPT_ACCESS),
  );
}

function isInspectionGone(queryClient: QueryClient, inspectionId: string) {
  return (
    queryClient.getQueryData(fieldInspectionQueries.access(inspectionId).queryKey)?.isGone === true
  );
}

function canMeanGone(error: unknown) {
  if (!isAppError(error) || error.code === 'network' || error.code === 'unauthenticated') {
    return false;
  }
  return (
    error.reason === undefined ||
    error.reason === 'inspection_not_found' ||
    error.reason === 'inspection_not_in_progress'
  );
}

async function showEditError(queryClient: QueryClient, inspectionId: string, error: unknown) {
  if (canMeanGone(error)) {
    await queryClient.invalidateQueries({
      queryKey: fieldInspectionQueries.workspace(inspectionId).queryKey,
      refetchType: 'all',
    });
    if (isInspectionGone(queryClient, inspectionId)) {
      updateAccess(queryClient, inspectionId, (current) => ({ ...current, hasLostChanges: true }));
      const reason = goneReason(
        await queryClient
          .query({ ...fieldInspectionQueries.outcome(inspectionId), staleTime: OUTCOME_FRESH_MS })
          .catch(() => null),
      );
      toast.warning(
        i18n.t(reason ? `fieldInspection:gone.reason.${reason}` : 'fieldInspection:gone.title'),
        { id: CLOSED_TOAST_ID, description: i18n.t('fieldInspection:gone.lost') },
      );
      return;
    }
  }
  const isClosed = hasReason(error, 'inspection_not_in_progress');
  toast.error(translateError(error), isClosed ? { id: CLOSED_TOAST_ID } : undefined);
}

export function inspectionEditKeys(inspectionId: string) {
  return [SAVE_ANSWER_KEY, ADD_MEDIA_KEY, REMOVE_MEDIA_KEY].map((key) => [...key, inspectionId]);
}

function updateUnsavedAnswers(
  queryClient: QueryClient,
  inspectionId: string,
  update: (current: UnsavedAnswers) => UnsavedAnswers,
) {
  queryClient.setQueryData(
    fieldInspectionQueries.unsavedAnswers(inspectionId).queryKey,
    (current: UnsavedAnswers | undefined) => update(current ?? {}),
  );
}

function updateLostChanges(
  queryClient: QueryClient,
  inspectionId: string,
  update: (current: LostChanges) => LostChanges,
) {
  queryClient.setQueryData(
    fieldInspectionQueries.lostChanges(inspectionId).queryKey,
    (current: LostChanges | undefined) => update(current ?? {}),
  );
}

function dropAnswersOfEarlierRequests(queryClient: QueryClient, inspection: WorkspaceInspection) {
  if (inspection.review_status !== 'changes_requested') {
    return;
  }
  const { queryKey } = fieldInspectionQueries.unsavedAnswers(inspection.id);
  const dropped = Object.entries(queryClient.getQueryData(queryKey) ?? {}).flatMap(
    ([questionId, entry]) =>
      entry && entry.requestedAt !== inspection.changes_requested_at
        ? [[questionId, entry.changeId] as const]
        : [],
  );
  if (dropped.length === 0) {
    return;
  }
  updateUnsavedAnswers(queryClient, inspection.id, (current) =>
    dropped.reduce((kept, [questionId]) => withoutQuestion(kept, questionId), current),
  );
  updateLostChanges(queryClient, inspection.id, (current) => ({
    ...current,
    ...Object.fromEntries(dropped),
  }));
}

function withoutQuestion<T>(
  current: Partial<Record<string, T>>,
  questionId: string,
): Partial<Record<string, T>> {
  return Object.fromEntries(Object.entries(current).filter(([id]) => id !== questionId));
}

function afterSave(
  current: UnsavedAnswers,
  questionId: string,
  changeId: number | undefined,
  version: number | null,
): UnsavedAnswers {
  const entry = current[questionId];
  if (!entry) {
    return current;
  }
  return entry.changeId === changeId
    ? withoutQuestion(current, questionId)
    : {
        ...current,
        [questionId]: { ...entry, baseVersion: Math.max(entry.baseVersion, version ?? 0) },
      };
}

function markFailedSave(
  queryClient: QueryClient,
  inspectionId: string,
  questionId: string,
  changeId: number | undefined,
  error: unknown,
): boolean {
  const entry = queryClient.getQueryData(
    fieldInspectionQueries.unsavedAnswers(inspectionId).queryKey,
  )?.[questionId];
  if (!entry || entry.changeId !== changeId) {
    return false;
  }
  updateUnsavedAnswers(queryClient, inspectionId, (current) => ({
    ...current,
    [questionId]: {
      ...entry,
      hasFailed: true,
      isChangedElsewhere: hasReason(error, 'answer_changed_elsewhere'),
      refusedAt: Date.now(),
    },
  }));
  return true;
}

async function sendAnswer(input: Parameters<typeof saveAnswer>[0]) {
  try {
    return await saveAnswer(input);
  } catch (error) {
    if (hasReason(error, 'answer_save_outdated')) {
      return null;
    }
    throw error;
  }
}

function confirmSave(
  queryClient: QueryClient,
  inspectionId: string,
  questionId: string,
  changeId: number | undefined,
  saved: Pick<WorkspaceAnswer, 'answer' | 'note'> & { version: number | null },
) {
  const { queryKey } = fieldInspectionQueries.workspace(inspectionId);
  const workspace = queryClient.getQueryState(queryKey);
  const isReloading = workspace?.isInvalidated === true || workspace?.fetchStatus !== 'idle';
  const known = workspace?.data?.answers.find((answer) => answer.question_id === questionId);
  const knownVersion = known?.version ?? 0;
  const { version, note } = saved;
  const isNewer = version !== null && version > knownVersion;
  const isWhole = saved.answer !== null || version === knownVersion + 1;
  if (isNewer && isWhole) {
    queryClient.setQueryData(
      queryKey,
      (current: WorkspaceState | undefined) =>
        current && {
          ...current,
          answers: [
            ...current.answers.filter((answer) => answer.question_id !== questionId),
            {
              question_id: questionId,
              answer: saved.answer ?? known?.answer ?? null,
              note,
              version,
            },
          ],
        },
      { updatedAt: workspace?.dataUpdatedAt ?? 0 },
    );
  }
  updateUnsavedAnswers(queryClient, inspectionId, (current) =>
    afterSave(current, questionId, changeId, version),
  );
  updateLostChanges(queryClient, inspectionId, (current) =>
    changeId !== undefined && current[questionId] === changeId
      ? withoutQuestion(current, questionId)
      : current,
  );
  if (isReloading || version === null || (isNewer && saved.answer === null)) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

export function useStartInspection(inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationKey: startInspectionKey(inspectionId),
    mutationFn: async (input: {
      signature: Blob;
      signerName: string;
      language: Locale;
      sectionIds: string[];
      clientAgreedAt: string | null;
    }) => {
      const path = signaturePath(inspectionId);
      rememberSignatureUpload(inspectionId, path);
      try {
        await uploadInspectionFile(path, input.signature, 'image/png');
        await startInspection({
          inspectionId,
          signerName: input.signerName,
          language: input.language,
          signaturePath: path,
          sectionIds: input.sectionIds,
          clientAgreedAt: input.clientAgreedAt,
        });
      } catch (error) {
        const workspace = await readAgain(queryClient, inspectionId).catch(() => null);
        if (isInspectionGone(queryClient, inspectionId)) {
          return 'gone';
        }
        if (!workspace) {
          throw error;
        }
        if (!workspace.consent) {
          await removeInspectionFiles([path]).catch(() => undefined);
          throw error;
        }
      }
      forgetSignatureUploads(inspectionId);
      return 'signed';
    },
    onSettled: invalidate,
  });
}

let lastChangeId = 0;

function nextChangeId() {
  lastChangeId += 1;
  return lastChangeId;
}

type AnswerChange = {
  answer: InspectionAnswer | null;
  note: string;
  baseVersion: number;
};

type SentAnswerChange = AnswerChange & { requestedAt: string | null };

export function useSaveAnswer(
  inspectionId: string,
  questionId: string,
  requestedAt: string | null,
  messages: { changed: string; lost: string },
) {
  const queryClient = useQueryClient();
  const workspaceKey = fieldInspectionQueries.workspace(inspectionId).queryKey;
  const unsavedKey = fieldInspectionQueries.unsavedAnswers(inspectionId).queryKey;
  const unsavedAnswer = () => queryClient.getQueryData(unsavedKey)?.[questionId];
  const keepUnsaved = (input: SentAnswerChange, hasFailed: boolean) => {
    const changeId = nextChangeId();
    const workspace = queryClient.getQueryData(workspaceKey);
    const savedNote =
      workspace?.answers.find((answer) => answer.question_id === questionId)?.note ?? '';
    updateUnsavedAnswers(queryClient, inspectionId, (current) => ({
      ...current,
      [questionId]: {
        answer: input.answer ?? current[questionId]?.answer ?? null,
        note: input.note,
        isNoteUnsaved: current[questionId]?.isNoteUnsaved === true || input.note !== savedNote,
        hasFailed,
        isChangedElsewhere: false,
        refusedAt: 0,
        baseVersion: current[questionId]?.baseVersion ?? input.baseVersion,
        changeId,
        requestedAt: input.requestedAt,
      },
    }));
    return changeId;
  };
  const sayLost = () => toast.warning(messages.lost, { id: `answer-lost-${questionId}` });

  const { mutate } = useMutation({
    mutationKey: [...SAVE_ANSWER_KEY, inspectionId],
    scope: { id: [...SAVE_ANSWER_KEY, inspectionId, questionId].join(':') },
    mutationFn: async (input: SentAnswerChange) => {
      const unsaved = unsavedAnswer();
      const sent = { answer: input.answer ?? unsaved?.answer ?? null, note: input.note };
      const version = await sendAnswer({
        inspectionId,
        questionId,
        ...sent,
        baseVersion: unsaved?.baseVersion ?? input.baseVersion,
        requestedAt: input.requestedAt,
      });
      return { ...sent, version };
    },
    meta: { silent: true },
    onMutate: (input) => ({ changeId: keepUnsaved(input, false) }),
    onSuccess: (saved, _input, { changeId }) => {
      confirmSave(queryClient, inspectionId, questionId, changeId, saved);
    },
    onError: async (error, _input, context) => {
      const isLatest = markFailedSave(
        queryClient,
        inspectionId,
        questionId,
        context?.changeId,
        error,
      );
      if (hasReason(error, 'review_request_changed')) {
        sayLost();
      } else if (isLatest) {
        if (hasReason(error, 'answer_changed_elsewhere')) {
          toast.warning(messages.changed, { id: `answer-changed-${questionId}` });
        } else {
          await showEditError(queryClient, inspectionId, error);
        }
      }
      void queryClient.invalidateQueries({ queryKey: workspaceKey });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: fieldInspectionQueries.progress(inspectionId).queryKey,
      });
      if (queryClient.isMutating({ mutationKey: [...SAVE_ANSWER_KEY, inspectionId] }) <= 1) {
        void queryClient.invalidateQueries({
          queryKey: inspectionQueries.all(),
          refetchType: 'none',
        });
      }
    },
  });

  return {
    save: (input: AnswerChange) => {
      const inspection = queryClient.getQueryData(workspaceKey)?.inspection;
      if (
        inspection?.review_status === 'changes_requested' &&
        inspection.changes_requested_at !== requestedAt
      ) {
        updateLostChanges(queryClient, inspectionId, (current) => ({
          ...current,
          [questionId]: nextChangeId(),
        }));
        sayLost();
        return;
      }
      const entry = unsavedAnswer();
      if (isInspectionGone(queryClient, inspectionId)) {
        keepUnsaved({ ...input, requestedAt: entry ? entry.requestedAt : requestedAt }, true);
        return;
      }
      if (!entry?.isChangedElsewhere) {
        mutate({ ...input, requestedAt: entry ? entry.requestedAt : requestedAt });
        return;
      }
      updateUnsavedAnswers(queryClient, inspectionId, (current) => ({
        ...current,
        [questionId]: {
          ...entry,
          answer: input.answer ?? entry.answer,
          note: input.note,
          changeId: nextChangeId(),
        },
      }));
    },
    keepOwn: (note: string, savedVersion: number) => {
      const entry = unsavedAnswer();
      if (entry) {
        updateUnsavedAnswers(queryClient, inspectionId, (current) => ({
          ...current,
          [questionId]: { ...entry, baseVersion: savedVersion },
        }));
        mutate({
          answer: null,
          note,
          baseVersion: savedVersion,
          requestedAt: entry.requestedAt,
        });
      }
    },
    takeSaved: () => {
      updateUnsavedAnswers(queryClient, inspectionId, (current) =>
        withoutQuestion(current, questionId),
      );
    },
  };
}

async function questionMediaFiles(kind: InspectionMediaKind, file: File) {
  if (kind === 'video') {
    const extension = (file.name.split('.').pop() ?? 'mp4').toLowerCase();
    return { full: file, thumb: null, contentType: file.type, extension };
  }
  const bitmap = await createImageBitmap(file);
  try {
    const full = await scaledWebp(bitmap, PHOTO_MAX_EDGE);
    const thumb = await scaledWebp(bitmap, PHOTO_THUMB_MAX_EDGE);
    return { full, thumb, contentType: 'image/webp', extension: 'webp' };
  } finally {
    bitmap.close();
  }
}

export function useAddMedia(inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInspection(inspectionId);
  const mutationKey = [...ADD_MEDIA_KEY, inspectionId];
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join(':') },
    mutationFn: async (input: { questionId: string; kind: InspectionMediaKind; file: File }) => {
      const files = await questionMediaFiles(input.kind, input.file);
      const path = questionMediaPath(inspectionId, files.extension);
      const thumbPath = photoThumbPath(path);
      const uploaded = thumbPath && files.thumb ? [path, thumbPath] : [path];
      await uploadInspectionFile(path, files.full, files.contentType);
      try {
        if (thumbPath && files.thumb) {
          await uploadInspectionFile(thumbPath, files.thumb, files.contentType);
        }
        await registerMedia({
          inspectionId,
          questionId: input.questionId,
          kind: input.kind,
          path,
          mimeType: files.contentType,
          sizeBytes: files.full.size,
        });
      } catch (error) {
        await removeInspectionFiles(uploaded).catch(() => undefined);
        throw error;
      }
    },
    meta: { silent: true },
    onError: (error) => showEditError(queryClient, inspectionId, error),
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        await invalidate();
      }
    },
  });
}

export function useRemoveMedia(inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationKey: [...REMOVE_MEDIA_KEY, inspectionId],
    mutationFn: async (mediaId: string) => {
      const path = await unregisterMedia(mediaId);
      await removeInspectionFiles(withThumbPaths([path])).catch(() => undefined);
    },
    meta: { silent: true },
    onError: (error) => showEditError(queryClient, inspectionId, error),
    onSettled: invalidate,
  });
}

async function saveUnsavedAnswers(queryClient: QueryClient, inspectionId: string): Promise<void> {
  await waitForEdits(queryClient, inspectionId);
  const unsaved = Object.entries(
    queryClient.getQueryData(fieldInspectionQueries.unsavedAnswers(inspectionId).queryKey) ?? {},
  );
  if (unsaved.length === 0) {
    return;
  }
  if (unsaved.some(([, entry]) => entry?.isChangedElsewhere)) {
    throw new AppError('conflict', 'An answer changed elsewhere is waiting for a choice', {
      reason: 'answer_changed_elsewhere',
    });
  }
  for (const [questionId, entry] of unsaved) {
    if (entry) {
      const { answer, note, baseVersion, changeId, requestedAt } = entry;
      try {
        const version = await sendAnswer({
          inspectionId,
          questionId,
          answer,
          note,
          baseVersion,
          requestedAt,
        });
        confirmSave(queryClient, inspectionId, questionId, changeId, { answer, note, version });
      } catch (error) {
        if (markFailedSave(queryClient, inspectionId, questionId, changeId, error)) {
          throw error;
        }
      }
    }
  }
  await saveUnsavedAnswers(queryClient, inspectionId);
}

function waitForEdits(queryClient: QueryClient, inspectionId: string) {
  const isIdle = () =>
    inspectionEditKeys(inspectionId).every(
      (mutationKey) => queryClient.isMutating({ mutationKey }) === 0,
    );
  return new Promise<void>((resolve) => {
    if (isIdle()) {
      resolve();
      return;
    }
    const unsubscribe = queryClient.getMutationCache().subscribe(() => {
      if (isIdle()) {
        unsubscribe();
        resolve();
      }
    });
  });
}

type Seen = {
  requestedAt: string | null;
  seenScore: number | null;
};

async function checkRequest(
  queryClient: QueryClient,
  inspectionId: string,
  requestedAt: string,
): Promise<'same' | 'requestChanged' | 'requestUnread'> {
  const query = fieldInspectionQueries.workspace(inspectionId);
  const openRequest = await getOpenRequest(inspectionId).catch(() => requestedAt);
  if (openRequest === requestedAt) {
    return 'same';
  }
  try {
    await queryClient.cancelQueries({ queryKey: query.queryKey });
    await Promise.race([
      queryClient.query({ ...query, staleTime: 0, retry: false, networkMode: 'always' }),
      new Promise((_resolve, reject) => {
        setTimeout(() => {
          reject(new AppError('network', 'Reading the new request took too long'));
        }, REQUEST_READ_TIMEOUT_MS);
      }),
    ]);
    return 'requestChanged';
  } catch {
    return 'requestUnread';
  }
}

async function checkBeforeSending(
  queryClient: QueryClient,
  inspectionId: string,
  { requestedAt, seenScore }: Seen,
): Promise<SendCheck> {
  if (requestedAt !== null) {
    const status = await checkRequest(queryClient, inspectionId, requestedAt);
    if (status !== 'same') {
      return { status };
    }
  }
  await saveUnsavedAnswers(queryClient, inspectionId);
  const query = fieldInspectionQueries.progress(inspectionId);
  let progress: Progress;
  try {
    await queryClient.cancelQueries({ queryKey: query.queryKey });
    progress = await queryClient.query({
      ...query,
      staleTime: 0,
      retry: false,
      networkMode: 'always',
    });
  } catch {
    return { status: 'unread' };
  }
  if (progress.answered < progress.total || progress.missing_media > 0) {
    await queryClient.invalidateQueries({
      queryKey: fieldInspectionQueries.workspace(inspectionId).queryKey,
    });
    return { status: 'incomplete' };
  }
  if (isSameShownScore(seenScore, progress.score)) {
    return { status: 'ready', score: progress.score };
  }
  void queryClient.invalidateQueries({
    queryKey: fieldInspectionQueries.workspace(inspectionId).queryKey,
  });
  return { status: 'changed', from: seenScore, to: progress.score };
}

export function useCheckBeforeSending(inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationFn: (seen: Seen) => checkBeforeSending(queryClient, inspectionId, seen),
    networkMode: 'always',
    meta: { silent: true },
    onSuccess: (check) => {
      if (check.status === 'unread') {
        void invalidate();
      }
    },
    onError: invalidate,
  });
}

export function useSubmitInspection(inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInspection(inspectionId);
  const mutationKey = [...SUBMIT_KEY, inspectionId];
  const submit = useMutation({
    mutationKey,
    mutationFn: async (input: {
      ownerName: string;
      seenScore: number | null;
    }): Promise<SendResult> => {
      const check = await checkBeforeSending(queryClient, inspectionId, {
        requestedAt: null,
        seenScore: input.seenScore,
      });
      if (check.status !== 'ready') {
        return check;
      }
      await submitInspection({ inspectionId, ownerName: input.ownerName });
      return { status: 'sent' };
    },
    networkMode: 'always',
    meta: { silent: true },
    onSettled: invalidate,
  });
  return { ...submit, isAlreadySending: () => queryClient.isMutating({ mutationKey }) > 0 };
}

export function useResubmitInspection(inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationFn: async (input: Seen): Promise<SendResult> => {
      const check = await checkBeforeSending(queryClient, inspectionId, input);
      if (check.status !== 'ready') {
        return check;
      }
      await resubmitInspection(inspectionId, input.requestedAt);
      updateLostChanges(queryClient, inspectionId, () => ({}));
      return { status: 'sent' };
    },
    networkMode: 'always',
    meta: { silent: true },
    onSettled: invalidate,
  });
}
