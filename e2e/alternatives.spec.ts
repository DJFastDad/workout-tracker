import { expect, test } from '@playwright/test';
import { start } from './helpers';

test('program alternatives show on the program and swap in one tap', async ({ page }) => {
  await start(page, '/');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Programs' })
    .click();
  await page.getByRole('link', { name: /Bodybuilding Transformation System/ }).click();

  // Alternatives are listed under each exercise of the first day.
  await page.getByText('Week 1', { exact: true }).click();
  await expect(page.getByTestId('pe-alternatives').first()).toContainText(
    'Alternatives: 45° Incline DB Press, 45° Incline Machine Press',
  );

  await page.getByRole('button', { name: 'Start Program' }).click();
  await page.getByRole('button', { name: /^Start Bodybuilding/ }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Train' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();

  const first = page.getByRole('article').first();
  await expect(first).toContainText('45° Incline Barbell Press');
  await expect(first.getByTestId('set-target').first()).toHaveText('Target: 6-8 reps, RPE 6');
  await first.getByRole('button', { name: /Options for/ }).click();
  await page.getByRole('button', { name: 'Swap exercise' }).click();

  const prescribed = page.getByTestId('picker-prescribed');
  await expect(prescribed.getByRole('button')).toHaveCount(2);
  await prescribed.getByRole('button', { name: /^45° Incline DB Press/ }).click();
  await page.getByRole('button', { name: 'Today only' }).click();

  await expect(page.getByRole('article').first()).toContainText('45° Incline DB Press');
  await expect(page.getByRole('article').first()).toContainText('Swapped');

  // The original is now offered as a way back.
  await page
    .getByRole('article')
    .first()
    .getByRole('button', { name: /Options for/ })
    .click();
  await page.getByRole('button', { name: 'Swap exercise' }).click();
  await expect(
    page
      .getByTestId('picker-prescribed')
      .getByRole('button', { name: /45° Incline Barbell Press/ }),
  ).toBeVisible();
});
