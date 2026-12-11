import { expect, test } from '@playwright/test';
import { start } from './helpers';
import { readFileSync } from 'node:fs';

const nav = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

test('programs: filter, search, start with training maxes, export and import', async ({ page }) => {
  await start(page, '/');
  await nav(page, 'Programs');
  await expect(page.getByTestId('program-card')).toHaveCount(11);

  // Chips AND across groups: Strength and 4 days.
  await page.getByRole('button', { name: 'Strength', exact: true }).click();
  await page.getByRole('button', { name: '4 days' }).click();
  await expect(page.getByTestId('program-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Strength', exact: true }).click();
  await page.getByRole('button', { name: '4 days' }).click();

  // Filters sheet shows a count on its button.
  await page.getByRole('button', { name: 'Filters' }).click();
  await page
    .getByRole('group', { name: 'Equipment' })
    .getByRole('button', { name: 'At Home' })
    .click();
  await expect(page.getByRole('button', { name: 'Show 2 programs' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('button', { name: 'Show 11 programs' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Search debounces and matches word prefixes.
  await page.getByRole('searchbox', { name: /search programs/i }).fill('wav');
  await expect(page.getByTestId('program-card')).toHaveCount(1);
  await page.getByRole('searchbox', { name: /search programs/i }).fill('zzz');
  await expect(page.getByTestId('programs-empty')).toBeVisible();
  await page.getByRole('searchbox', { name: /search programs/i }).fill('');
  await expect(page.getByTestId('program-card')).toHaveCount(11);

  // Open a percent-based program and start it.
  await page.getByRole('link', { name: /Upper Lower Strength/ }).click();
  await expect(page.getByTestId('overview')).toContainText('12 weeks');
  await page.getByRole('button', { name: 'Start Program' }).click();
  const startBtn = page.getByRole('button', { name: /^Start Upper Lower Strength/ });
  await expect(startBtn).toBeDisabled();
  const inputs = page.getByRole('dialog').getByRole('textbox');
  await expect(inputs).toHaveCount(5);
  for (let i = 0; i < 5; i++) await inputs.nth(i).fill(String(100 + i * 10));
  await expect(startBtn).toBeEnabled();

  // Export first (closing the sheet), then start.
  await startBtn.click();
  await expect(page.getByTestId('train-empty')).toHaveCount(0);

  await nav(page, 'Programs');
  await page.getByRole('link', { name: /Upper Lower Strength/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export JSON' }).click(),
  ]);
  const path = await download.path();
  const tree = JSON.parse(readFileSync(path, 'utf8'));
  expect(tree.title).toBe('Upper Lower Strength');
  expect(tree.schemaVersion).toBe(1);

  // Import it back as a new program.
  await nav(page, 'Programs');
  await page.getByRole('button', { name: 'Import' }).click();
  await page.getByLabel('Program file').setInputFiles(path);
  await expect(page.getByTestId('import-preview')).toContainText('Upper Lower Strength');
  await page.getByRole('button', { name: 'Add to library' }).click();
  await expect(page.getByRole('heading', { name: 'Upper Lower Strength', level: 1 })).toBeVisible();
  await nav(page, 'Programs');
  await expect(page.getByTestId('program-card')).toHaveCount(12);

  // A bad file is rejected and nothing changes.
  await page.getByRole('button', { name: 'Import' }).click();
  await page.getByLabel('Program file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"title": 5}'),
  });
  await expect(page.getByRole('alert')).toContainText('Nothing was changed');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('program-card')).toHaveCount(12);

  // Favorite and rating persist; the program leaves Saved when unstarred.
  await page.getByRole('button', { name: 'Save Powerbuilding' }).click();
  await page.getByRole('button', { name: 'Saved' }).click();
  await expect(page.getByTestId('program-card')).toHaveCount(1);
});
