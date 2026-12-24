import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import ro from '@/i18n/locales/ro/fieldInspection.json';
import { buildAgendaInspection } from '@/test/factories/agenda-inspection';
import { signedInAs } from '@/test/factories/auth';
import { buildWorkspaceInspection } from '@/test/factories/field-inspection';
import { workspaceHandlers, workspaceSections } from '@/test/msw/handlers/field-inspection';
import { agendaResponse } from '@/test/msw/handlers/inspections';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';
import { rememberSignatureUpload, signatureUploads } from '../signature-uploads';

const REFUSE_URL = supabaseUrl('/rest/v1/rpc/refuse_inspection_consent');
const WORKSPACE_URL = supabaseUrl('/rest/v1/rpc/inspector_workspace');

const VISIT = buildWorkspaceInspection();

function refusal(message: string) {
  return postgrestErrorResponse('P0001', message, 400);
}

async function openVisit() {
  await renderAppRoute(`/field/inspections/${VISIT.id}`, { auth: signedInAs('inspector') });
  return userEvent.setup();
}

async function openDialog(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: ro.refuse.open }));
  return screen.findByRole('alertdialog', { name: ro.refuse.dialogTitle });
}

async function confirmRefusal(user: UserEvent, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: ro.refuse.confirm }));
}

describe('refusing the consent', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-24T07:00:00.000Z'));
    vi.spyOn(toast, 'success');
    vi.spyOn(toast, 'error');
    window.localStorage.clear();
    server.use(...workspaceHandlers({ inspection: VISIT }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('records the refusal, takes the visit out of the agenda and goes there', async () => {
    let payload: unknown;
    let isRefused = false;
    server.use(
      http.post(REFUSE_URL, async ({ request }) => {
        payload = await request.json();
        isRefused = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(supabaseUrl('/rest/v1/rpc/inspector_agenda'), () =>
        HttpResponse.json(
          isRefused ? [] : [buildAgendaInspection({ id: VISIT.id, starts_at: VISIT.starts_at })],
        ),
      ),
    );
    const user = await openVisit();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText(ro.refuse.note), ' Nu vrea poze. ');
    await confirmRefusal(user, dialog);

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(ro.refuse.done);
    });
    expect(payload).toEqual({ p_inspection_id: VISIT.id, p_note: 'Nu vrea poze.' });
    await waitFor(() => {
      expect(screen.queryByText(new RegExp(VISIT.address_text, 'u'))).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('heading', { name: ro.consent.title })).not.toBeInTheDocument();
  });

  it('keeps the ticks when the refusal is given up', async () => {
    const user = await openVisit();
    const check = await screen.findByRole('checkbox', { name: workspaceSections[0]?.check_ro });
    await user.click(check);
    await openDialog(user);
    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(check).toBeChecked();
  });

  it('sends once and stays open while sending', async () => {
    let sent = 0;
    server.use(
      http.post(REFUSE_URL, async () => {
        sent += 1;
        await delay(300);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = await openVisit();
    const dialog = await openDialog(user);
    await user.dblClick(within(dialog).getByRole('button', { name: ro.refuse.confirm }));
    await user.keyboard('{Escape}');

    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: ro.refuse.pending })).toBeDisabled();
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(ro.refuse.done);
    });
    expect(sent).toBe(1);
  });

  it('deletes the signatures uploaded before the refusal', async () => {
    const path = `${VISIT.id}/signature/old.png`;
    rememberSignatureUpload(VISIT.id, path);
    const steps: unknown[] = [];
    server.use(
      http.delete(supabaseUrl('/storage/v1/object/inspection-media'), async ({ request }) => {
        steps.push(await request.json());
        return HttpResponse.json([]);
      }),
      http.post(REFUSE_URL, () => {
        steps.push('refuse');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = await openVisit();
    await confirmRefusal(user, await openDialog(user));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(ro.refuse.done);
    });
    expect(steps).toEqual([{ prefixes: [path] }, 'refuse']);
    expect(signatureUploads(VISIT.id)).toEqual([]);
  });

  it('sends the inspector to the administrator when a signature cannot be deleted', async () => {
    server.use(http.post(REFUSE_URL, () => refusal('signature_not_removed')));
    const user = await openVisit();
    const dialog = await openDialog(user);
    await confirmRefusal(user, dialog);

    expect(await within(dialog).findByText(ro.refuse.stuckSignature)).toBeInTheDocument();
  });

  it('asks for another try when the deletion of the signature did not reach the server', async () => {
    rememberSignatureUpload(VISIT.id, `${VISIT.id}/signature/old.png`);
    server.use(
      http.delete(supabaseUrl('/storage/v1/object/inspection-media'), () => HttpResponse.error()),
      http.post(REFUSE_URL, () => refusal('signature_not_removed')),
    );
    const user = await openVisit();
    const dialog = await openDialog(user);
    await confirmRefusal(user, dialog);

    expect(
      await within(dialog).findByText(ro.refuse.signatureNotDeleted, {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(signatureUploads(VISIT.id)).toHaveLength(1);
  });

  it('keeps the note when neither the refusal nor the visit can be checked', async () => {
    const user = await openVisit();
    const dialog = await openDialog(user);
    server.use(
      http.post(REFUSE_URL, () => HttpResponse.error()),
      http.post(WORKSPACE_URL, () => HttpResponse.error()),
    );
    await user.type(within(dialog).getByLabelText(ro.refuse.note), 'Nu vrea poze.');
    await confirmRefusal(user, dialog);

    expect(
      await within(dialog).findByText(ro.refuse.unknown, {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(ro.refuse.note)).toHaveValue('Nu vrea poze.');
  });

  it('says that the refusal was not saved when the visit is unchanged', async () => {
    server.use(http.post(REFUSE_URL, () => HttpResponse.error()));
    const user = await openVisit();
    const dialog = await openDialog(user);
    await confirmRefusal(user, dialog);

    expect(await within(dialog).findByText(ro.refuse.notSaved)).toBeInTheDocument();
  });

  it('closes the dialog and locks the page when the visit is no longer available', async () => {
    const user = await openVisit();
    const dialog = await openDialog(user);
    server.use(
      http.post(REFUSE_URL, () => refusal('inspection_not_found')),
      http.post(WORKSPACE_URL, () => HttpResponse.json([])),
      agendaResponse([]),
    );
    await confirmRefusal(user, dialog);

    expect(await screen.findByText(ro.gone.title)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.refuse.open })).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says when the visit was moved to another time', async () => {
    const user = await openVisit();
    const dialog = await openDialog(user);
    server.use(
      http.post(REFUSE_URL, () => refusal('inspection_not_startable')),
      http.post(WORKSPACE_URL, () =>
        HttpResponse.json([{ ...VISIT, starts_at: '2026-11-26T09:00:00.000Z' }]),
      ),
    );
    await confirmRefusal(user, dialog);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Vizita a fost mutată: 26/u));
    });
    expect(screen.getByRole('button', { name: ro.refuse.open })).toBeDisabled();
  });

  it('says when the inspection has already started', async () => {
    const user = await openVisit();
    const dialog = await openDialog(user);
    server.use(
      http.post(REFUSE_URL, () => refusal('inspection_not_startable')),
      ...workspaceHandlers({
        inspection: {
          ...VISIT,
          status: 'in_progress',
          form_version_id: 'wv1',
          consent_version_id: 'cv1',
        },
        consent: {
          language: 'ro',
          signer_name: VISIT.access_name,
          signed_at: '2026-11-24T07:00:00.000Z',
        },
      }),
    );
    await confirmRefusal(user, dialog);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(ro.refuse.started);
    });
    expect(screen.queryByRole('button', { name: ro.refuse.open })).not.toBeInTheDocument();
  });

  it.each([
    ['2026-11-24T06:00:00.000Z', /poți înregistra refuzul de la/u],
    ['2026-11-25T07:00:00.000Z', ro.refuse.past],
  ])('explains at %s why the refusal is not possible', async (now, text) => {
    vi.setSystemTime(new Date(now));
    await openVisit();

    expect(await screen.findByRole('button', { name: ro.refuse.open })).toBeDisabled();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('stays possible on the visit day after its end', async () => {
    vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));
    await openVisit();

    expect(await screen.findByRole('button', { name: ro.refuse.open })).toBeEnabled();
  });
});
