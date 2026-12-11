import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { start } from './helpers';

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

async function quickLog(page: Page) {
  await page.getByTestId('quick-workout').click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('barbell bench');
  await page
    .getByRole('button', { name: /^Barbell Bench Press/ })
    .first()
    .click();
  const card = page.getByRole('article').first();
  await card.getByRole('textbox', { name: /Set 1 weight/ }).fill('60');
  await card.getByRole('button', { name: 'Complete set 1' }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByTestId('summary')).toBeVisible();
  const [img] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save share image' }).click(),
  ]);
  expect(img.suggestedFilename()).toMatch(/\.png$/);
  await page.getByRole('link', { name: /Back to Train/ }).click();
}

test('first run asks once, applies the answers and lands on Programs', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('first-run')).toBeVisible();
  await page.getByRole('group', { name: 'Units' }).getByRole('button', { name: 'lb' }).click();
  await page.getByRole('textbox', { name: /Bodyweight/ }).fill('180');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('link', { name: 'Generate program' })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('first-run')).toHaveCount(0);
  await page.goto('/#/progress/bodyweight');
  await expect(page.getByText('180 lb').first()).toBeVisible();
});

test('backup, CSV, erase and restore round trip', async ({ page }) => {
  await start(page, '/');
  await quickLog(page);

  // A fresh install with data and no backup gets a gentle reminder.
  await expect(page.getByTestId('backup-reminder')).toBeVisible();

  await nav(page, 'Settings');
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export sets as CSV' }).click(),
  ]);
  const csv = readFileSync((await csvDownload.path())!, 'utf8');
  expect(csv.split('\n')[0]).toBe(
    'date,workout,exercise,set,type,weight_kg,weight_display,reps,rpe,rir,e1rm_kg,is_pr',
  );
  expect(csv).toContain('Quick workout,Barbell Bench Press,1,working,60,60,8');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export backup' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^lifting-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const backupPath = (await download.path())!;
  const parsed = JSON.parse(readFileSync(backupPath, 'utf8'));
  expect(parsed.schemaVersion).toBe(1);
  expect(parsed.tables.loggedSets.length).toBe(1);
  await expect(page.getByTestId('last-backup')).not.toContainText('never');

  // The reminder is gone after a backup.
  await nav(page, 'Train');
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0);

  // Erase everything.
  await nav(page, 'Settings');
  await page.getByRole('button', { name: 'Erase all data' }).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await expect(page.getByTestId('first-run')).toBeVisible();
  await page.getByTestId('first-run').locator('button.link').click();
  await expect(page.getByTestId('program-card')).toHaveCount(11); // re-seeded
  await nav(page, 'Train');
  await expect(page.getByText('Recent')).toHaveCount(0);

  // Restore: a bad file is explained, a good one replaces and writes a safety backup first.
  await nav(page, 'Settings');
  await page.getByLabel('Choose backup file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello": 1}'),
  });
  await expect(page.getByText('That file is not a Lifting Tracker backup.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByLabel('Choose backup file').setInputFiles(backupPath);
  await expect(page.getByTestId('backup-counts')).toContainText('Logged sets');
  const [safety] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Replace everything' }).click(),
  ]);
  expect(safety.suggestedFilename()).toMatch(/^lifting-safety-backup-/);
  await expect(page.getByText('Backup restored')).toBeVisible();
  await nav(page, 'Train');
  await expect(page.getByText('Recent')).toBeVisible();
  await nav(page, 'Progress');
  await expect(page.getByTestId('pr-board')).toBeVisible();
});

test('settings: plates, rest, week start and rebuild', async ({ page }) => {
  await start(page, '/#/settings');
  await page.getByRole('button', { name: 'Add plate' }).click();
  await expect(page.getByRole('textbox', { name: /Plate 8 weight/ })).toBeVisible();
  await page.getByRole('button', { name: 'Remove plate 8' }).click();
  await expect(page.getByRole('textbox', { name: /Plate 8 weight/ })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Default rest in seconds' }).fill('90');
  await page.getByLabel('Week starts on').selectOption('0');
  await page.getByRole('button', { name: 'Rebuild derived data' }).click();
  await expect(page.getByText(/Recomputed records/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Default rest in seconds' })).toHaveValue('90');
  await expect(page.getByLabel('Week starts on')).toHaveValue('0');
});

test('share image and year in review save a PNG', async ({ page }) => {
  await start(page, '/');
  await quickLog(page);
  await page.goto('/#/progress/review');
  await expect(page.getByTestId('review-cards')).toBeVisible();
  await expect(page.getByRole('article', { name: '1 workouts' })).toBeVisible();
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save image' }).first().click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^lifting-\d{4}-totals\.png$/);
  const png = readFileSync((await dl.path())!);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
});
