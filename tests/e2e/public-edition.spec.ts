import { expect, test } from '@playwright/test';

test.describe('Vienna Open-Data Workbench (CC BY 4.0 Public Edition) — E2E & Compliance', () => {
  test('Full zero-rent open-data walkthrough, CC BY 4.0 attributions, 9 loaded PNGs & zero errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const httpErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('response', (res) => {
      if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    // 1. Verify no rent_sqm / immopreise text leaks in rendered UI
    const initialBody = await page.locator('body').innerText();
    expect(initialBody).not.toMatch(/rent_sqm|immopreise|Net Rent \/ m²/i);
    expect(initialBody).toMatch(/CC BY 4\.0/);

    // 2. Verify CC BY 4.0 footer attribution
    const footer = page.getByTestId('open-license-footer');
    await expect(footer).toContainText(/Statistik Austria/);
    await expect(footer).toContainText(/Stadt Wien/);
    await expect(footer).toContainText(/CC BY 4\.0/);

    // 3. Verify 5-Var Open Extended R² (~88.21%) & Auto-Optimizer & 7 Graph Modes
    await expect(page.getByTestId('wb-kpi-r2')).toContainText(/88\.21%/);
    await page.getByTestId('wb-optimizer-toggle').click();
    await page.getByTestId('wb-opt-run-btn').click();
    await expect(page.getByTestId('wb-opt-cand-0')).toBeVisible();
    await page.getByTestId('wb-opt-apply-0').click();

    for (const mode of ['map', 'cohort_fit', 'ame', 'calibration', 'bivariate', 'heatmap', 'flowchart']) {
      await page.getByTestId(`graph-tab-${mode}`).click();
      const txt = await page.getByTestId('workbench-graph-card').innerText();
      expect(txt).not.toMatch(/\bNaN\b|\bundefined\b|\[object Object\]/);
    }

    // 4. Secondary tabs: District Explorer, Robustness, Spatial, Data & Licenses, Figures Archive
    await page.getByTestId('nav-tab-explorer').click();
    await expect(page.getByTestId('district-explorer-page')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(/rent_sqm|immopreise/i);

    await page.getByTestId('nav-tab-robustness').click();
    await expect(page.locator('#robustness')).toBeVisible();
    await expect(page.getByTestId('robustness-spec-table')).toContainText(/Single-Year Cross-Section \(2021\)/);
    await expect(page.getByTestId('robustness-spec-table')).toContainText(/Single-Year Cross-Section \(2024\)/);
    await expect(page.getByTestId('robustness-stability-table')).toHaveCount(0);
    await page.getByTestId('robustness-custom-label').fill('Custom Test Bench');
    await page.getByTestId('robustness-add-custom-btn').click();
    await expect(page.getByTestId('robustness-spec-table')).toContainText(/Custom Test Bench/);
    await page.getByTestId('robustness-delete-row-pooled_no_fe').click();
    await expect(page.getByTestId('robustness-restore-btn')).toBeVisible();
    await page.getByTestId('robustness-restore-btn').click();
    expect(await page.locator('body').innerText()).not.toMatch(/rent_sqm|immopreise/i);

    await page.getByTestId('nav-tab-spatial').click();
    await expect(page.locator('#spatial')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(/rent_sqm|immopreise/i);

    await page.getByTestId('nav-tab-historical').click();
    await expect(page.getByTestId('historical-causal-page')).toBeVisible();
    await expect(page.getByTestId('historical-did-table')).toContainText(/Children/);
    await page.getByTestId('causal-preset-outer_boom_4').click();
    await page.getByTestId('historical-chart-view').getByText('33-Yr Paths (1991–24)').click();
    await expect(page.getByTestId('causal-trajectories-chart')).toBeVisible();
    await page.getByTestId('historical-chart-view').getByText('1991 vs. 2024 Lock-In').click();
    await expect(page.getByTestId('causal-persistence-chart')).toBeVisible();
    expect(await page.getByTestId('historical-causal-page').innerText()).not.toMatch(/\bNaN\b|\bundefined\b/);

    await page.getByTestId('nav-tab-sources').click();
    await expect(page.getByTestId('methodology-sources-table')).toContainText(/CC BY 4\.0/);
    expect(await page.getByTestId('data-sources-page').innerText()).not.toMatch(/immopreise|vienna_districts_trend/i);

    await page.getByTestId('nav-tab-figures').click();
    const imgs = page.getByTestId('methodology-figures-gallery').locator('img');
    expect(await imgs.count()).toBe(9);
    const broken = await imgs.evaluateAll((els) =>
      els.filter((im) => !(im as HTMLImageElement).complete || (im as HTMLImageElement).naturalWidth === 0).length,
    );
    expect(broken).toBe(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(httpErrors).toEqual([]);
  });

  test('Mobile (375x812) zero horizontal overflow in public edition', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/', { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
