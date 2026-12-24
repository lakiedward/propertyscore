import { createFileRoute, notFound } from '@tanstack/react-router';
import { z } from 'zod';
import { panelPageHead } from '@/components/layout/panel-page-head';
import { PendingPage } from '@/components/layout/pending-page';
import {
  fieldInspectionQueries,
  InspectionUnavailable,
  InspectionWorkspacePage,
} from '@/features/field-inspection';
import { loadFeatureNamespaces } from '@/i18n/i18n';
import { isAppError } from '@/lib/errors';

const workspaceSearchSchema = z.object({
  section: z.string().max(40).optional().catch(undefined),
});

export const Route = createFileRoute('/_authenticated/field/inspections/$inspectionId')({
  validateSearch: workspaceSearchSchema,
  beforeLoad: () => loadFeatureNamespaces(['fieldInspection']),
  loader: async ({ context, params }) => {
    const load = async () => {
      const [workspace] = await Promise.all([
        context.queryClient.query({
          ...fieldInspectionQueries.workspace(params.inspectionId),
          staleTime: 'static',
        }),
        context.queryClient
          .query(fieldInspectionQueries.progress(params.inspectionId))
          .catch(() => undefined),
      ]);
      await context.queryClient.query(
        fieldInspectionQueries.content(workspace.formVersionId, workspace.consentVersionId),
      );
    };
    const isMissing = (error: unknown) => isAppError(error) && error.code === 'not_found';
    try {
      await load();
    } catch (error) {
      if (isAppError(error) && error.code === 'validation') {
        throw notFound();
      }
      if (!isMissing(error)) {
        throw error;
      }
      const outcomeQuery = fieldInspectionQueries.outcome(params.inspectionId);
      const outcome = await context.queryClient
        .query({ ...outcomeQuery, staleTime: 0 })
        .catch(() => null);
      const isBack =
        outcome === 'assigned' &&
        context.queryClient.getQueryState(
          fieldInspectionQueries.workspace(params.inspectionId).queryKey,
        )?.status === 'success';
      if (!isBack) {
        throw notFound();
      }
      await load();
    }
  },
  head: panelPageHead('panel.field.nav.current'),
  pendingComponent: PendingPage,
  notFoundComponent: InspectionUnavailable,
  component: InspectionWorkspacePage,
});
