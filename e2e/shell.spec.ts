import { expect, test } from '@playwright/test';
import { start } from './helpers';

test('shell loads, seeds once, and reloads offline', async ({ page, context }) => {
  await start(page, '/');
  await expect(page.getByTestId('train-empty')).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Wait until the worker controls the page so the offline reload is served from cache.
  await page
    .waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 15000,
    })
    .catch(async () => {
      await page.reload();
    });
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Programs' })
    .click();
  await expect(page.getByTestId('program-card')).toHaveCount(11);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await page.getByRole('button', { name: 'dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await context.setOffline(false);
});
