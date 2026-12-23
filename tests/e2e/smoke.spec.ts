import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.SCREENSHOT_DIR;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.goto('./');
});

test('setup -> quick start -> plan grid, cell detail, sliders, rule switch', async ({ page }) => {
  await expect(page.getByTestId('dataset-chip')).toContainText('games');
  await expect(page.getByTestId('riot-disclaimer')).toContainText("isn't endorsed by Riot Games");
  await shot(page, '01-setup');
  await page.getByTestId('quick-start').click();
  await expect(page.getByTestId('plan-cell')).toHaveCount(25, { timeout: 60_000 });
  await expect(page.locator('[data-testid=erosion] polyline')).toHaveCount(10);
  await expect(page.getByTestId('computed-in')).toContainText('Computed in');
  await page.getByTestId('plan-cell').nth(6).click();
  await expect(page.getByTestId('cell-reason')).toContainText(/P\(played\)=\d\.\d\d|denial \d\.\d\d/);
  await expect(page.getByTestId('backups').locator('li')).toHaveCount(3);
  await shot(page, '02-plan');
  // all 25 assigned champions are distinct
  const names = await page.getByTestId('plan-cell').locator('span.truncate').allTextContents();
  expect(new Set(names).size).toBe(25);
  // denial slider changes the plan
  const before = (await page.getByTestId('plan-grid').textContent()) ?? '';
  await page.getByLabel('Denial weight').fill('2');
  await expect.poll(async () => (await page.getByTestId('plan-grid').textContent()) ?? '', { timeout: 30_000 }).not.toBe(before);
  await expect(page.getByTestId('plan-grid')).toContainText('deny');
  // switch to soft -> no deny labels
  await page.getByRole('link', { name: 'Setup', exact: true }).click();
  await page.getByTestId('rule-soft').click();
  await page.getByTestId('plan-series').click();
  await expect(page.getByTestId('plan-cell')).toHaveCount(25, { timeout: 60_000 });
  await expect.poll(async () => (await page.getByTestId('computed-in').textContent()) ?? '', { timeout: 30_000 }).toContain('Computed in');
  await expect(page.getByTestId('plan-grid')).not.toContainText('deny');
});

test('same team twice blocks planning', async ({ page }) => {
  await page.getByTestId('team-select-1').click();
  const teamA = await page.getByTestId('team-select-0').inputValue();
  await page.getByTestId('team-select-1').fill(teamA);
  await page.locator('ul button', { hasText: teamA }).first().click();
  await expect(page.getByTestId('same-team')).toBeVisible();
  await expect(page.getByTestId('plan-series')).toBeDisabled();
});

test('live ledger: record a game, burned champions, undo, persistence', async ({ page }) => {
  await page.getByTestId('quick-start').click();
  await expect(page.getByTestId('plan-cell')).toHaveCount(25, { timeout: 60_000 });
  await page.getByRole('link', { name: 'Live Ledger' }).click();
  const champs = ['Ambessa', 'Vi', 'Orianna', 'Ezreal', 'Nautilus', 'Rumble', 'Xin Zhao', 'Azir', 'Varus', 'Rell'];
  const roles = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];
  for (let i = 0; i < 10; i++) {
    const all = page.locator(`input[aria-label$="${roles[i % 5]} pick"]`);
    const target = i < 5 ? all.first() : all.last();
    await target.click();
    await target.fill(champs[i]!);
    await target.press('Enter');
  }
  await page.getByTestId('winner-0').check();
  await page.getByTestId('record-game').click();
  await expect(page.getByTestId('score-text')).toContainText('1–0');
  await expect(page.getByTestId('burned-tray')).toContainText('Ambessa');
  await expect(page.getByTestId('plan-cell').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-testid=plan-grid] tbody th').first()).toContainText('G2', { timeout: 60_000 });
  // burned champion cannot be selected in game 2
  const top = page.locator('input[aria-label$="TOP pick"]').last();
  await top.click();
  await top.fill('Ambessa');
  const opt = page.locator('li[role=option][data-burned=true]', { hasText: 'Ambessa' });
  await expect(opt).toHaveAttribute('aria-disabled', 'true');
  await expect(opt.locator('span.line-through')).toHaveCount(1);
  await top.press('Enter');
  await expect(page.getByTestId('picker-error').first()).toContainText('burned');
  await top.press('Escape');
  await shot(page, '03-ledger');
  // reload keeps the series
  await page.reload();
  await expect(page.getByTestId('score-text')).toContainText('1–0');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('score-text')).toContainText('0–0');
});

const GAME_ONE = ['Ambessa', 'Vi', 'Orianna', 'Ezreal', 'Nautilus', 'Rumble', 'Xin Zhao', 'Azir', 'Varus', 'Rell'];

/** Fill the two game 1 drafts on the Live Ledger with GAME_ONE and record the game for Team A. */
const recordGameOne = async (page: Page) => {
  const roles = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];
  for (let i = 0; i < 10; i++) {
    const all = page.locator(`input[aria-label$="${roles[i % 5]} pick"]`);
    const target = i < 5 ? all.first() : all.last();
    await target.click();
    await target.fill(GAME_ONE[i]!);
    await target.press('Enter');
  }
  await page.getByTestId('winner-0').check();
  await page.getByTestId('record-game').click();
  await expect(page.getByTestId('score-text')).toContainText('1–0');
};

test('share link: copy and restore the series in a fresh browser context', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByTestId('quick-start').click();
  await expect(page.getByTestId('plan-cell')).toHaveCount(25, { timeout: 60_000 });
  await page.getByRole('link', { name: 'Live Ledger' }).click();
  await recordGameOne(page);
  const teams = await page.getByTestId('score').locator('div.truncate').allTextContents();

  await page.getByTestId('copy-link').click();
  await expect(page.getByTestId('copy-link-status')).toContainText('Link copied');
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toContain('#/ledger?s=');

  const fresh = await browser.newContext();
  const shared = await fresh.newPage();
  await shared.goto(url);
  await expect(shared.getByTestId('score-text')).toContainText('1–0', { timeout: 60_000 });
  expect(await shared.getByTestId('score').locator('div.truncate').allTextContents()).toEqual(teams);
  for (const c of GAME_ONE) await expect(shared.getByTestId('burned-tray')).toContainText(c);
  await expect(shared.getByTestId('share-invalid')).toHaveCount(0);
  await fresh.close();
});

test('share link: an invalid payload shows a dismissible notice and keeps the saved series', async ({ page }) => {
  await page.getByTestId('quick-start').click();
  await expect(page.getByTestId('plan-cell')).toHaveCount(25, { timeout: 60_000 });
  await page.getByRole('link', { name: 'Live Ledger' }).click();
  await recordGameOne(page);

  await page.goto('./#/ledger?s=not-a-valid-payload');
  await page.reload();
  await expect(page.getByTestId('share-invalid')).toContainText('invalid or out of date');
  // falls back to the saved local series
  await expect(page.getByTestId('score-text')).toContainText('1–0');
  await expect(page.getByTestId('burned-tray')).toContainText('Ambessa');
  await page.getByTestId('share-invalid-dismiss').click();
  await expect(page.getByTestId('share-invalid')).toHaveCount(0);
});

test('model card shows backtest numbers and rule table', async ({ page }) => {
  await page.getByRole('link', { name: 'Model Card' }).click();
  await expect(page.getByTestId('MID-top5-model')).toContainText('%');
  await expect(page.getByTestId('rule-table')).toContainText('hard');
  await shot(page, '05-model-card');
});

test('replay: select a long series and step', async ({ page }) => {
  await page.getByRole('link', { name: 'Replay' }).click();
  await page.getByLabel('Minimum games').selectOption('4');
  await page.getByTestId('series-item').first().click();
  await expect(page.getByTestId('replay-banner')).toContainText('Model trained only on games before', { timeout: 60_000 });
  await expect(page.getByTestId('replay-row')).toHaveCount(10);
  const t1 = await page.getByTestId('tally').textContent();
  await page.getByTestId('next-game').click();
  await expect(page.getByTestId('replay-burned').locator('span[title]')).toHaveCount(10);
  await expect(page.getByTestId('tally')).not.toHaveText(t1 ?? '');
  await expect(page.getByTestId('tally')).toContainText('/20');
  await shot(page, '04-replay');
});

test('scouting sheet shows 5 player tables', async ({ page }) => {
  await page.getByRole('link', { name: 'Scouting' }).click();
  await expect(page.getByTestId('scout-table')).toHaveCount(5, { timeout: 60_000 });
  await expect(page.getByTestId('depth')).toHaveCount(5);
  await shot(page, '06-scouting');
});

test('prep vs Cloud9 Kia quick start shows the GRID blind-pick rate', async ({ page }) => {
  await page.getByTestId('quick-start-c9').click();
  await expect(page.getByTestId('plan-cell')).toHaveCount(25, { timeout: 60_000 });
  // The first champion with GRID picks: most are in the aggregates, but not all.
  const cells = page.getByTestId('plan-cell');
  let found = false;
  for (let i = 0; i < 25 && !found; i++) {
    await cells.nth(i).click();
    found = await page.getByTestId('cell-grid').isVisible();
  }
  expect(found).toBe(true);
  await expect(page.getByTestId('cell-grid')).toContainText(/Blind-pick rate \(GRID\): \d+% of \d+ picks?/);
  await shot(page, '07-grid-blind-pick');
  // Cloud9 Kia's GRID tendencies and the cross-check are reported too.
  await page.getByRole('link', { name: 'Scouting' }).click();
  await expect(page.getByTestId('grid-c9')).toContainText('Ban targets');
  await expect(page.getByTestId('grid-c9')).toContainText('First-rotation priorities');
  await shot(page, '08-grid-scouting');
  await page.getByRole('link', { name: 'Model Card' }).click();
  await expect(page.getByTestId('grid-verify')).toContainText('Player picks that agree');
});
