import { screen } from '@testing-library/react';
import ro from '@/i18n/locales/ro/auth.json';
import { privateDraftKey } from '@/lib/session-drafts';
import { signedInAs } from '@/test/factories/auth';
import { renderWithProviders } from '@/test/render';
import { SignOutDialog } from './sign-out-dialog';

async function openDialog() {
  await renderWithProviders(<SignOutDialog isOpen onOpenChange={vi.fn()} />, {
    auth: signedInAs('admin'),
  });
  return screen.findByRole('alertdialog', { name: ro.signOut.title });
}

describe('SignOutDialog', () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('warns that the unsent notes are deleted', async () => {
    window.sessionStorage.setItem(privateDraftKey('review'), '{}');
    expect(await openDialog()).toHaveAccessibleDescription(ro.signOut.textWithDrafts);
  });

  it('keeps the usual text without unsent notes', async () => {
    expect(await openDialog()).toHaveAccessibleDescription(ro.signOut.text);
  });
});
