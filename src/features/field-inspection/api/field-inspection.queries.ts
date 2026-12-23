import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { inspectionQueries } from '@/features/inspections';
import { translateError } from '@/i18n/error-message';
import type { Locale } from '@/i18n/i18n';
import { isAppError } from '@/lib/errors';
import { scaledWebp } from '@/lib/images';
import {
  HISTORY_PAGE_SIZE,
  PHOTO_MAX_EDGE,
  PHOTO_THUMB_MAX_EDGE,
  type InspectionAnswer,
  type InspectionMediaKind,
  type UnsavedNotes,
  type WorkspaceState,
} from '../field-inspection.types';
import {
  getProgress,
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

const SAVE_ANSWER_KEY = ['field-inspection', 'save-answer'] as const;

const ADD_MEDIA_KEY = ['field-inspection', 'add-media'] as const;

const REMOVE_MEDIA_KEY = ['field-inspection', 'remove-media'] as const;

export const CLOSED_TOAST_ID = 'inspection-closed';

export const fieldInspectionQueries = {
  all: () => ['field-inspection'] as const,
  workspace: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'workspace', inspectionId],
      queryFn: () => getWorkspace(inspectionId),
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
  unsavedNotes: (inspectionId: string) =>
    queryOptions({
      queryKey: [...fieldInspectionQueries.all(), 'unsaved-notes', inspectionId],
      queryFn: (): UnsavedNotes => ({}),
      initialData: {},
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

function showEditError(error: unknown) {
  const isClosed = isAppError(error) && error.reason === 'inspection_not_in_progress';
  toast.error(translateError(error), isClosed ? { id: CLOSED_TOAST_ID } : undefined);
}

export function inspectionEditKeys(inspectionId: string) {
  return [SAVE_ANSWER_KEY, ADD_MEDIA_KEY, REMOVE_MEDIA_KEY].map((key) => [...key, inspectionId]);
}

function updateUnsavedNotes(
  queryClient: QueryClient,
  inspectionId: string,
  update: (current: UnsavedNotes) => UnsavedNotes,
) {
  queryClient.setQueryData(
    fieldInspectionQueries.unsavedNotes(inspectionId).queryKey,
    (current: UnsavedNotes | undefined) => update(current ?? {}),
  );
}

function withoutSavedNote(current: UnsavedNotes, questionId: string, note: string): UnsavedNotes {
  return current[questionId]?.note === note
    ? Object.fromEntries(Object.entries(current).filter(([id]) => id !== questionId))
    : current;
}

export function useStartInspection(inspectionId: string) {
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationFn: async (input: {
      signature: Blob;
      signerName: string;
      language: Locale;
      sectionIds: string[];
    }) => {
      const path = signaturePath(inspectionId);
      await uploadInspectionFile(path, input.signature, 'image/png');
      try {
        await startInspection({
          inspectionId,
          signerName: input.signerName,
          language: input.language,
          signaturePath: path,
          sectionIds: input.sectionIds,
        });
      } catch (error) {
        await removeInspectionFiles([path]).catch(() => undefined);
        throw error;
      }
    },
    onSettled: invalidate,
  });
}

export function useSaveAnswer(inspectionId: string) {
  const queryClient = useQueryClient();
  const workspaceKey = fieldInspectionQueries.workspace(inspectionId).queryKey;
  return useMutation({
    mutationKey: [...SAVE_ANSWER_KEY, inspectionId],
    mutationFn: (input: { questionId: string; answer: InspectionAnswer | null; note: string }) =>
      saveAnswer({ inspectionId, ...input }),
    meta: { silent: true },
    onMutate: async (input) => {
      updateUnsavedNotes(queryClient, inspectionId, (current) => ({
        ...current,
        [input.questionId]: { note: input.note, hasFailed: false },
      }));
      await queryClient.cancelQueries({ queryKey: workspaceKey });
      queryClient.setQueryData(workspaceKey, (current: WorkspaceState | undefined) => {
        if (!current) {
          return current;
        }
        const previous = current.answers.find((answer) => answer.question_id === input.questionId);
        return {
          ...current,
          answers: [
            ...current.answers.filter((answer) => answer.question_id !== input.questionId),
            {
              question_id: input.questionId,
              answer: input.answer ?? previous?.answer ?? null,
              note: input.note,
            },
          ],
        };
      });
    },
    onSuccess: (_data, input) => {
      updateUnsavedNotes(queryClient, inspectionId, (current) =>
        withoutSavedNote(current, input.questionId, input.note),
      );
    },
    onError: (error, input) => {
      showEditError(error);
      updateUnsavedNotes(queryClient, inspectionId, (current) =>
        current[input.questionId]?.note === input.note
          ? { ...current, [input.questionId]: { note: input.note, hasFailed: true } }
          : current,
      );
      return queryClient.invalidateQueries({ queryKey: workspaceKey });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: fieldInspectionQueries.progress(inspectionId).queryKey,
      });
      if (queryClient.isMutating({ mutationKey: [...SAVE_ANSWER_KEY, inspectionId] }) <= 1) {
        await queryClient.invalidateQueries({
          queryKey: inspectionQueries.all(),
          refetchType: 'none',
        });
      }
    },
  });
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
    onError: showEditError,
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        await invalidate();
      }
    },
  });
}

export function useRemoveMedia(inspectionId: string) {
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationKey: [...REMOVE_MEDIA_KEY, inspectionId],
    mutationFn: async (mediaId: string) => {
      const path = await unregisterMedia(mediaId);
      await removeInspectionFiles(withThumbPaths([path])).catch(() => undefined);
    },
    meta: { silent: true },
    onError: showEditError,
    onSettled: invalidate,
  });
}

export function useSubmitInspection(inspectionId: string) {
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationFn: (ownerName: string) => submitInspection({ inspectionId, ownerName }),
    meta: { silent: true },
    onSuccess: invalidate,
  });
}

export function useResubmitInspection(inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInspection(inspectionId);
  return useMutation({
    mutationFn: async (requestedAt: string | null) => {
      const unsaved = queryClient.getQueryData<UnsavedNotes>(
        fieldInspectionQueries.unsavedNotes(inspectionId).queryKey,
      );
      for (const [questionId, entry] of Object.entries(unsaved ?? {})) {
        if (entry) {
          await saveAnswer({ inspectionId, questionId, answer: null, note: entry.note });
          updateUnsavedNotes(queryClient, inspectionId, (current) =>
            withoutSavedNote(current, questionId, entry.note),
          );
        }
      }
      await resubmitInspection(inspectionId);
      return requestedAt;
    },
    meta: { silent: true },
    onSettled: invalidate,
  });
}
