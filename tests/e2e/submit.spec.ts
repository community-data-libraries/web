import { expect, test } from '@playwright/test';

// The suggestion form (/submit). The site is static, so the page can't read the address
// when it is built: the confirmation after Netlify Forms sends people back must be shown
// by the page's own script.
const SUBMIT = '/web/submit';

test.describe('suggest a data resource', () => {
  test('shows the confirmation when Netlify Forms sends people back', async ({ page }) => {
    await page.goto(`${SUBMIT}?submitted=true`);

    const banner = page.locator('#submit-success');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Submission received');
    // A refresh shouldn't show it again.
    await expect(page).not.toHaveURL(/submitted=true/);
  });

  test('hides the confirmation on a plain visit', async ({ page }) => {
    await page.goto(SUBMIT);
    await expect(page.locator('#submit-success')).toBeHidden();
  });

  test('does not promise a confirmation email', async ({ page }) => {
    await page.goto(SUBMIT);
    await expect(page.locator('body')).not.toContainText(/confirmation email/i);
  });
});
