import { expect, test } from '@playwright/test';
import { start } from './helpers';

const nav = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

async function startProgram(page: import('@playwright/test').Page) {
  await start(page, '/');
  await nav(page, 'Programs');
  await page.getByRole('link', { name: /Upper Lower Strength/ }).click();
  await page.getByRole('button', { name: 'Start Program' }).click();
  const inputs = page.getByRole('dialog').getByRole('textbox');
  for (let i = 0; i < 5; i++) await inputs.nth(i).fill('100');
  await page.getByRole('button', { name: /^Start Upper Lower Strength/ }).click();
}

test('log a program workout, survive a reload, finish and advance', async ({ page }) => {
  await startProgram(page);
  await expect(page.getByTestId('active-program')).toBeVisible();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);

  const first = page.getByRole('article').first();
  await expect(first).toBeVisible();
  const rows = first.getByTestId('set-row');
  const count = await rows.count();
  expect(count).toBeGreaterThan(1);

  // Percent-of-max sets were prefilled; complete the first set.
  await first.getByRole('button', { name: 'Complete set 1' }).click();
  await expect(first.getByRole('button', { name: 'Undo set 1' })).toBeVisible();

  // Reload mid-workout: the logged set is still done and the Train tab offers resume.
  await page.reload();
  await expect(
    page.getByRole('article').first().getByRole('button', { name: 'Undo set 1' }),
  ).toBeVisible();
  await page.getByRole('link', { name: /Back to Train/ }).click();
  await expect(page.getByTestId('resume-banner')).toBeVisible();
  await page.getByRole('link', { name: 'Resume workout' }).click();

  // Finish: the incomplete sets are removed and the program advances.
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByTestId('summary')).toBeVisible();
  await page.getByRole('link', { name: /Back to Train/ }).click();
  await expect(page.getByTestId('resume-banner')).toHaveCount(0);
  await expect(page.getByTestId('active-program')).toContainText('day 2 of 4');
});

test('quick workout: zero weight is blocked, swap and discard work', async ({ page }) => {
  await start(page, '/');
  await page.getByTestId('quick-workout').click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('barbell bench');
  await page
    .getByRole('button', { name: /^Barbell Bench Press/ })
    .first()
    .click();
  const card = page.getByRole('article').first();
  await card.getByRole('button', { name: 'Complete set 1' }).click();
  await expect(card.getByRole('button', { name: 'Complete set 1' })).toBeVisible();
  await card.getByRole('textbox', { name: /Set 1 weight/ }).fill('60');
  await card.getByRole('textbox', { name: /Set 1 reps/ }).fill('8');
  await card.getByRole('button', { name: 'Complete set 1' }).click();
  await expect(card.getByRole('button', { name: 'Undo set 1' })).toBeVisible();

  await card.getByRole('button', { name: 'Swap exercise' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('dumbbell bench');
  await page
    .getByRole('button', { name: /^Dumbbell Bench Press/ })
    .first()
    .click();
  await page
    .getByRole('dialog', { name: 'Swap exercise' })
    .getByRole('button', { name: 'Swap Exercise', exact: true })
    .click();
  await expect(page.getByRole('article')).toHaveCount(2);

  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Discard workout' }).click();
  await expect(page.getByTestId('resume-banner')).toHaveCount(0);
});

test('rest timer starts after a set, plate calculator and warm-ups work', async ({ page }) => {
  await start(page, '/');
  await page.getByTestId('quick-workout').click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('barbell bench');
  await page
    .getByRole('button', { name: /^Barbell Bench Press/ })
    .first()
    .click();
  const card = page.getByRole('article').first();
  await card.getByRole('textbox', { name: /Set 1 weight/ }).fill('100');
  await card.getByRole('textbox', { name: /Set 1 reps/ }).fill('5');

  await card.getByRole('button', { name: /Options for/ }).click();
  await page.getByRole('button', { name: 'Add warm-up sets' }).click();
  await expect(card.getByTestId('set-row')).toHaveCount(6);

  await card.getByRole('button', { name: /Options for/ }).click();
  await page.getByRole('button', { name: 'Plate calculator' }).click();
  await expect(page.getByTestId('plate-result')).toContainText('Each side');
  await page.getByRole('button', { name: 'Close' }).click();

  await card.getByRole('button', { name: 'Complete set 1' }).click();
  await expect(page.getByTestId('rest-bar')).toBeVisible();
  await page.getByRole('button', { name: 'Add 15 seconds' }).click();
  await page.getByTestId('rest-bar').getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByTestId('rest-bar')).toHaveCount(0);
});
