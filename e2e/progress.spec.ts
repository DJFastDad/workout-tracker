import { expect, test } from '@playwright/test';
import { start } from './helpers';

const nav = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

// 1x1 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function logBench(page: import('@playwright/test').Page, weights: string[]) {
  await page.getByTestId('quick-workout').click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('barbell bench');
  await page
    .getByRole('button', { name: /^Barbell Bench Press/ })
    .first()
    .click();
  const card = page.getByRole('article').first();
  for (const [i, w] of weights.entries()) {
    await card.getByRole('textbox', { name: new RegExp(`Set ${i + 1} weight`) }).fill(w);
    await card.getByRole('textbox', { name: new RegExp(`Set ${i + 1} reps`) }).fill('5');
    await card.getByRole('button', { name: `Complete set ${i + 1}` }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByTestId('summary')).toBeVisible();
}

test('progress: records, weekly report, exercise page, calendar, bodyweight, photos', async ({
  page,
}) => {
  await start(page, '/');
  await nav(page, 'Progress');
  await expect(page.getByText('No workouts logged yet.')).toBeVisible();

  await nav(page, 'Train');
  await logBench(page, ['60', '70']);
  await page.getByRole('link', { name: /Back to Train/ }).click();

  await nav(page, 'Progress');
  await expect(page.getByTestId('pr-board')).toContainText('Barbell Bench Press');
  await expect(page.getByTestId('pr-board')).toContainText('70 kg x 5');
  await expect(page.getByTestId('weekly-report')).toContainText('Workouts');
  await expect(
    page.getByTestId('weekly-report').getByText('1', { exact: true }).first(),
  ).toBeVisible();

  // exercise page
  await page.getByRole('link', { name: /Exercises, records and charts/ }).click();
  await page.getByRole('link', { name: /Barbell Bench Press/ }).click();
  await expect(page.getByTestId('rep-table')).toContainText('70 kg');
  await expect(
    page.getByRole('img', { name: /Estimated 1RM for Barbell Bench Press/ }),
  ).toBeVisible();
  await page
    .getByRole('link', { name: /Progress/ })
    .first()
    .click();

  // calendar
  await page.getByRole('link', { name: 'History calendar' }).click();
  await page.getByRole('button', { name: /1 workout/ }).click();
  await expect(page.getByTestId('day-workouts')).toContainText('Quick workout');
  await page.getByTestId('day-workouts').getByRole('link').click();
  await expect(page.getByTestId('summary')).toBeVisible();
});

test('bodyweight and photos', async ({ page }) => {
  await start(page, '/#/progress/bodyweight');
  await page.getByRole('textbox', { name: /Bodyweight \(kg\)/ }).fill('82.5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('img', { name: 'Bodyweight' })).toBeVisible();
  await expect(page.getByText('82.5 kg').first()).toBeVisible();

  await start(page, '/#/progress/photos');
  await page.getByLabel('Choose photos').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: PNG },
    { name: 'b.png', mimeType: 'image/png', buffer: PNG },
  ]);
  await expect(page.getByTestId('photo-grid').getByRole('img')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /Compare/ })).toBeDisabled();
  const sel = page.getByRole('button', { name: /^Select photo/ });
  await sel.nth(0).click();
  await sel.nth(1).click();
  await page.getByRole('button', { name: /Compare \(2\)/ }).click();
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(2);
});

test('strength score, muscle tracker and trends', async ({ page }) => {
  await start(page, '/');
  await logBench(page, ['100']);
  await page.getByRole('link', { name: /Back to Train/ }).click();

  // Without bodyweight there is a prompt, not a score.
  await start(page, '/#/progress/strength');
  await expect(page.getByText(/Add your bodyweight/)).toBeVisible();
  await start(page, '/#/progress/bodyweight');
  await page.getByRole('textbox', { name: /Bodyweight \(kg\)/ }).fill('80');
  await page.getByRole('button', { name: 'Save' }).click();

  await start(page, '/#/progress/strength');
  await expect(page.getByTestId('score-card')).toContainText('68');
  await expect(page.getByTestId('score-card')).toContainText('Advanced');
  for (const v of ['Level', 'Max', 'Balance']) {
    await page.getByRole('button', { name: v, exact: true }).click();
  }
  await expect(page.getByText(/lowest scoring lift|at least two lifts/)).toBeVisible();

  await start(page, '/#/progress/muscles');
  await expect(page.getByTestId('heatmap')).toBeVisible();
  await page.getByRole('button', { name: 'Radar' }).click();
  await expect(page.getByTestId('radar')).toBeVisible();
  await page.getByRole('button', { name: 'Table' }).click();
  await expect(page.getByTestId('muscle-table')).toContainText('Chest');
  await expect(page.getByTestId('muscle-table')).toContainText('Below target');
  await page.getByRole('button', { name: 'Last week' }).click();
  await expect(page.getByText('No sets in this period.')).toBeVisible();

  await start(page, '/#/progress/trends');
  await expect(page.getByRole('img', { name: /Weekly volume/ })).toBeVisible();
});
