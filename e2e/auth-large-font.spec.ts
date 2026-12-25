import { expect, test } from '@playwright/test';
import { LoginPage } from './pages/login.page';
import { SignUpPage } from './pages/sign-up.page';

const VERY_LARGE_FONT_PX = 24;

const VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
];

test.use({
  launchOptions: { args: [`--blink-settings=defaultFontSize=${String(VERY_LARGE_FONT_PX)}`] },
});

for (const viewport of VIEWPORTS) {
  test.describe(`Very large browser font at ${String(viewport.width)}px`, () => {
    test.use({ viewport });

    test('keeps the sign-in button within reach', async ({ page }) => {
      const loginPage = new LoginPage(page);
      await loginPage.goto();
      await loginPage.submitButton.click();

      await expect(loginPage.submitButton).toBeInViewport({ ratio: 1 });
    });

    test('keeps the sign-up button within reach', async ({ page }) => {
      const signUpPage = new SignUpPage(page);
      await signUpPage.goto();
      await signUpPage.submitButton.click();

      await expect(signUpPage.submitButton).toBeVisible();
    });
  });
}
