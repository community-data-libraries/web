import { expect, test } from '@playwright/test';

const LIBRARIES = '/web/libraries/';

// web#66: the library list names each library by county and state, like its own page.
test.describe('community library list', () => {
  test('names each library by county and state', async ({ page }) => {
    await page.goto(LIBRARIES);

    const knox = page.locator('#library-list').getByRole('link', {
      name: 'Knox County, TN Community Data Library',
    });
    await expect(knox).toBeVisible();
    await expect(knox).toHaveAttribute('href', /knox-county/);

    const list = page.locator('#library-list');
    await expect(list).not.toContainText('Knox County Data Library');
    await expect(list).not.toContainText('Knoxville');
    await expect(list).toContainText('Tennessee');
    await expect(list).toContainText('FIPS 47093');
  });

  test('search by county, state or FIPS finds the library', async ({ page }) => {
    await page.goto(LIBRARIES);
    const search = page.getByRole('searchbox', { name: 'Search libraries' });
    const knox = page.getByRole('link', { name: 'Knox County, TN Community Data Library' });

    for (const query of ['Knox County', 'knox tn', '47093']) {
      await search.fill(query);
      await expect(knox).toBeVisible();
      await expect(page.locator('#library-no-match')).toBeHidden();
    }

    await search.fill('no such county');
    await expect(knox).toBeHidden();
    await expect(page.locator('#library-no-match')).toBeVisible();
  });
});
