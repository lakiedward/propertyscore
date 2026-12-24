import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/inspectionReport.json';
import { signedInAs } from '@/test/factories/auth';
import { buildInspectionReport, REPORT_ID } from '@/test/factories/inspection-report';
import {
  inspectionReportHandler,
  inspectionReportMissingHandler,
  reportFileLinksHandler,
} from '@/test/msw/handlers/inspection-report';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const PATH = `/account/inspections/${REPORT_ID}`;

function openReport() {
  return renderAppRoute(PATH, { auth: signedInAs() });
}

describe('InspectionReportPage', { timeout: 20_000 }, () => {
  it('shows the score, the approved limits and each category closed', async () => {
    server.use(inspectionReportHandler(buildInspectionReport()));
    await openReport();

    expect(await screen.findByText('7,5')).toBeInTheDocument();
    expect(screen.getByText(ro.score.about)).toBeInTheDocument();
    expect(
      screen.getByText(ro.disclaimer.replace('{{date}}', '10 decembrie 2026')),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Structură/u })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByRole('button', { name: /Gaze/u })).toHaveTextContent(
      ro.categories.notApplicable,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: roCommon.panel.account.nav.reports }),
    ).toBeInTheDocument();
  });

  it('opens a category with answers, notes and photos that can be enlarged', async () => {
    server.use(inspectionReportHandler(buildInspectionReport()), reportFileLinksHandler());
    const { user } = await openReport();

    await user.click(await screen.findByRole('button', { name: /Structură/u }));
    const question = screen.getByRole('article', { name: '1. Pereții au fisuri?' });
    expect(within(question).getByText(ro.question.answers.problem)).toBeInTheDocument();
    expect(within(question).getByText('Fisură de 2 mm lângă fereastră.')).toBeInTheDocument();
    await user.click(await within(question).findByRole('button', { name: /^Mărește/u }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it.each([
    { answer: 'acceptable' as const, text: ro.categories.acceptable_few.replace('{{count}}', '2') },
    { answer: 'good' as const, text: ro.categories.noProblems },
  ])('summarises a category with only $answer answers', async ({ answer, text }) => {
    const report = buildInspectionReport();
    server.use(
      inspectionReportHandler({
        ...report,
        categories: report.categories.map((category) => ({
          ...category,
          score: 6.7,
          questions: category.questions.map((question) => ({ ...question, answer })),
        })),
      }),
    );
    await openReport();

    expect(await screen.findByRole('button', { name: /Structură/u })).toHaveTextContent(text);
  });

  it('shows a problem even when the category has no score', async () => {
    const report = buildInspectionReport();
    server.use(
      inspectionReportHandler({
        ...report,
        categories: report.categories.map((category) => ({ ...category, score: null })),
      }),
    );
    await openReport();

    expect(await screen.findByRole('button', { name: /Structură/u })).toHaveTextContent(
      ro.categories.problems_one.replace('{{count}}', '1'),
    );
  });

  it.each([
    { moment: 'is opened', isOpened: true },
    { moment: 'fails to load', isOpened: false },
  ])(
    'asks once for new links when a photo $moment after the old ones expired',
    async ({ isOpened }) => {
      let requests = 0;
      server.use(
        http.post(supabaseUrl('/functions/v1/inspection-file-links'), async ({ request }) => {
          const { paths } = (await request.json()) as { paths: string[] };
          requests += 1;
          return HttpResponse.json({
            links: paths.map((path) => ({
              path,
              signedPath: `/storage/v1/object/sign/inspection-media/${path}?token=${requests}`,
            })),
          });
        }),
        inspectionReportHandler(buildInspectionReport()),
      );
      const { user } = await openReport();
      await user.click(await screen.findByRole('button', { name: /Structură/u }));
      const photo = await screen.findByRole('button', { name: /^Mărește/u });
      const now = Date.now();
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 61 * 60_000);
      const thumbnail = () => within(photo).getByRole('presentation', { hidden: true });
      if (isOpened) {
        await user.click(photo);
      } else {
        fireEvent.error(thumbnail());
        fireEvent.error(thumbnail());
      }

      await waitFor(() => {
        expect(thumbnail()).toHaveAttribute('src', expect.stringContaining('token=2'));
      });
      if (isOpened) {
        expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute(
          'src',
          expect.stringContaining('token=2'),
        );
      }
      expect(requests).toBe(2);
      clock.mockRestore();
    },
  );

  it('keeps numbering the questions across categories', async () => {
    server.use(inspectionReportHandler(buildInspectionReport()));
    const { user } = await openReport();

    await user.click(await screen.findByRole('button', { name: /Gaze/u }));
    expect(
      screen.getByRole('article', { name: '3. Instalația de gaz e în regulă?' }),
    ).toBeInTheDocument();
  });

  it('keeps the answers readable when the photo links fail and retries on request', async () => {
    let isBroken = true;
    server.use(
      http.post(supabaseUrl('/functions/v1/inspection-file-links'), () =>
        isBroken ? new HttpResponse(null, { status: 500 }) : undefined,
      ),
      reportFileLinksHandler(),
      inspectionReportHandler(buildInspectionReport()),
    );
    const { user } = await openReport();

    await user.click(await screen.findByRole('button', { name: /Structură/u }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ro.photos.error);
    expect(screen.getByText('Fisură de 2 mm lângă fereastră.')).toBeInTheDocument();
    isBroken = false;
    await user.click(within(alert).getByRole('button', { name: roCommon.actions.retry }));
    expect(await screen.findByRole('button', { name: /^Mărește/u })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('shows the signed agreement to the person who signed it', async () => {
    server.use(inspectionReportHandler(buildInspectionReport()));
    const { user } = await openReport();

    await user.click(await screen.findByRole('button', { name: new RegExp(ro.agreement.view) }));
    expect(screen.getByText('Sunt de acord cu fotografiile.')).toBeInTheDocument();
    expect(screen.getByText('Semnat de Ana Test')).toBeInTheDocument();
  });

  it('shows only that an agreement exists when somebody else signed it', async () => {
    server.use(
      inspectionReportHandler(
        buildInspectionReport({
          consent: {
            signed_at: '2026-12-10T09:05:00.000Z',
            signer_role: 'owner',
            language: null,
            signer_name: null,
            sections: null,
          },
        }),
      ),
    );
    await openReport();

    expect(await screen.findByText(ro.agreement.hiddenText)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: new RegExp(ro.agreement.view) }),
    ).not.toBeInTheDocument();
  });

  it.each([PATH, '/account/inspections/nu-exista'])(
    'explains why a report is not available at %s',
    async (path) => {
      server.use(inspectionReportMissingHandler());
      await renderAppRoute(path, { auth: signedInAs() });

      expect(await screen.findByText(ro.unavailable.title)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: ro.unavailable.action })).toHaveAttribute(
        'href',
        '/account/appointments',
      );
    },
  );
});
