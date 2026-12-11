import { expect, type Page } from '@playwright/test';

/** Opens a path and gets past the one-time welcome screen if it appears. */
export async function start(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  const welcome = page.getByTestId('first-run');
  const tabs = page.getByRole('navigation', { name: 'Main' });
  await expect(welcome.or(tabs).or(page.getByRole('banner')))
    .toBeVisible()
    .catch(() => undefined);
  if (await welcome.isVisible().catch(() => false)) {
    await welcome.locator('button.link').click();
    await expect(welcome).toHaveCount(0);
    await page.goto(path);
  }
}
