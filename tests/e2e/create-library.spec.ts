import { expect, test } from '@playwright/test';

// The Create a Community Library page (/create-community-library). Register a library only
// turns on once both confirmation boxes are ticked, and step 1 searches the published
// libraries in place. Knox County is the library in src/content/communities.
const CREATE = '/web/create-community-library';

test.describe('create a community library', () => {
  test('Register a library is off until both boxes are ticked', async ({ page }) => {
    await page.goto(CREATE);

    const register = page.locator('#register-library');
    const librarian = page.getByLabel(
      'I agree to assume the responsibilities of a community librarian.'
    );
    const noDuplicate = page.getByLabel(/I have reviewed the current list of libraries/);

    await expect(register).toHaveAttribute('aria-disabled', 'true');
    await expect(register).not.toHaveAttribute('href', /.*/);
    await expect(page.locator('#register-hint')).toBeVisible();

    await librarian.check();
    await expect(register).toHaveAttribute('aria-disabled', 'true');
    await expect(register).not.toHaveAttribute('href', /.*/);

    await librarian.uncheck();
    await noDuplicate.check();
    await expect(register).toHaveAttribute('aria-disabled', 'true');
    await expect(register).not.toHaveAttribute('href', /.*/);

    await librarian.check();
    await expect(register).not.toHaveAttribute('aria-disabled', /.*/);
    await expect(register).toHaveAttribute('href', '/web/librarian/register/');
    await expect(page.locator('#register-hint')).toBeHidden();
  });

  test('unticking either box turns Register a library off again', async ({ page }) => {
    await page.goto(CREATE);

    const register = page.locator('#register-library');
    const librarian = page.getByLabel(
      'I agree to assume the responsibilities of a community librarian.'
    );
    const noDuplicate = page.getByLabel(/I have reviewed the current list of libraries/);

    await librarian.check();
    await noDuplicate.check();
    await expect(register).toHaveAttribute('href', '/web/librarian/register/');

    await noDuplicate.uncheck();
    await expect(register).toHaveAttribute('aria-disabled', 'true');
    await expect(register).not.toHaveAttribute('href', /.*/);

    await noDuplicate.check();
    await librarian.uncheck();
    await expect(register).toHaveAttribute('aria-disabled', 'true');
    await expect(register).not.toHaveAttribute('href', /.*/);
  });

  test('clicking Register a library while it is off goes nowhere', async ({ page }) => {
    await page.goto(CREATE);
    await page.locator('#register-library').click({ force: true });
    await expect(page).toHaveURL(new RegExp(`${CREATE}/?$`));
  });

  test('once both boxes are ticked, Register a library opens the register page', async ({
    page,
  }) => {
    await page.goto(CREATE);
    await page
      .getByLabel('I agree to assume the responsibilities of a community librarian.')
      .check();
    await page.getByLabel(/I have reviewed the current list of libraries/).check();
    await page.locator('#register-library').click();
    await expect(page).toHaveURL(/\/web\/librarian\/register\/?$/);
  });

  test('step 1 finds an existing library by city, county or state', async ({ page }) => {
    await page.goto(CREATE);

    const step1 = page.locator('.steps ol > li').first();
    const search = step1.getByLabel('Search community libraries');
    const results = page.locator('#existing-list');
    const status = page.locator('#existing-status');

    // Nothing is listed until someone searches.
    await expect(results).toBeHidden();

    for (const query of ['Knox County', 'knox tn', '47093']) {
      await search.fill(query);
      await expect(results).toBeVisible();
      await expect(results.getByRole('link', { name: 'Knox County Data Library' })).toBeVisible();
      await expect(status).toContainText('contact its editors');
    }

    await search.fill('');
    await expect(results).toBeHidden();
  });

  test('step 1 says when no library matches', async ({ page }) => {
    await page.goto(CREATE);

    const search = page.getByLabel('Search community libraries');
    await search.fill('Zzyzx County');
    await search.press('Enter');

    await expect(page.locator('#existing-list')).toBeHidden();
    await expect(page.locator('#existing-status')).toContainText('No community library matches');
    // Enter doesn't leave the page.
    await expect(page).toHaveURL(new RegExp(`${CREATE}/?$`));
  });
});
