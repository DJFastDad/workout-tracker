import { expect, test } from '@playwright/test';
import { start } from './helpers';

const nav = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

test('generate a program, preview it and save it to Mine', async ({ page }) => {
  await start(page, '/');
  await nav(page, 'Programs');
  await page.getByRole('link', { name: 'Generate program' }).click();
  await page
    .getByRole('group', { name: 'Days per week' })
    .getByRole('button', { name: '4' })
    .click();
  await page.getByRole('group', { name: 'Goal' }).getByRole('button', { name: 'Strength' }).click();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  const gen = page.getByTestId('generated');
  await expect(gen).toBeVisible();
  const title = await gen.getByRole('heading', { level: 2 }).innerText();
  await gen.getByRole('button', { name: 'Save to Mine' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
  await nav(page, 'Programs');
  await page.getByRole('group', { name: 'Segment' }).getByRole('button', { name: 'Mine' }).click();
  await expect(page.getByTestId('program-card')).toHaveCount(1);
});

test('generator works with limited equipment', async ({ page }) => {
  await start(page, '/#/generate');
  await page.getByLabel('Equipment').selectOption('home');
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByTestId('generated')).toBeVisible();
});

test('builder: create, week-by-week differences, save, edit and keep changes', async ({ page }) => {
  await start(page, '/#/builder/new');
  await page.getByLabel('Title', { exact: true }).fill('My Bench Block');
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('barbell bench');
  await page
    .getByRole('button', { name: /^Barbell Bench Press/ })
    .first()
    .click();
  await expect(page.getByTestId('builder-exercise')).toHaveCount(1);

  // Saving a second week as a copy, then differing week 2 in the table.
  await page.getByRole('button', { name: 'Add week' }).click();
  await page.getByRole('button', { name: 'Week by week' }).click();
  const sets = page.getByRole('textbox', { name: /Week 2 sets for Barbell Bench Press/ });
  await sets.fill('5');
  await page
    .getByRole('combobox', { name: /Week 2 load type for Barbell Bench Press/ })
    .selectOption('pct1rm');
  await page.getByRole('textbox', { name: /Week 2 percent for Barbell Bench Press/ }).fill('85');
  await expect(
    page.getByRole('textbox', { name: /Week 1 sets for Barbell Bench Press/ }),
  ).toHaveValue('3');

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('My Bench Block');

  // The week 2 differences were stored.
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Week by week' }).click();
  await expect(
    page.getByRole('textbox', { name: /Week 2 sets for Barbell Bench Press/ }),
  ).toHaveValue('5');
  await expect(
    page.getByRole('textbox', { name: /Week 2 percent for Barbell Bench Press/ }),
  ).toHaveValue('85');
  await expect(
    page.getByRole('textbox', { name: /Week 1 sets for Barbell Bench Press/ }),
  ).toHaveValue('3');
  await page.getByRole('button', { name: 'Plan' }).click();

  // Edit: rename and add a day; both survive a save.
  await page.getByLabel('Title', { exact: true }).fill('My Bench Block v2');
  await page.getByRole('button', { name: 'Add day' }).click();
  await expect(page.getByRole('article', { name: 'Day 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  // A day with no exercises is rejected with a plain message and nothing is lost.
  await expect(page.getByRole('alert')).toContainText(/exercise/i);
  await page
    .getByRole('article', { name: 'Day 2' })
    .getByRole('button', { name: 'Add exercise' })
    .click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('barbell row');
  await page
    .getByRole('button', { name: /^Barbell Row/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('My Bench Block v2');
});

test('editing a built-in program edits a copy', async ({ page }) => {
  await start(page, '/');
  await nav(page, 'Programs');
  await page.getByRole('link', { name: /Upper Lower Strength/ }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(
    'Copy of Upper Lower Strength',
  );
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Edit program');
});
