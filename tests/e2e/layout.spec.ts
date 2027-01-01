import { test, expect, Page } from '@playwright/test';

/**
 * E2E tests of the interface around the canvas, with the real layout
 */

const nodeCount = (page: Page) => page.locator('#graph-stats');
const openMenu = (page: Page, menu: string) =>
  page.locator('#menu-bar').getByRole('button', { name: menu, exact: true }).click();
const chooseItem = async (page: Page, menu: string, item: string) => {
  await openMenu(page, menu);
  await page.getByRole('menu', { name: menu }).getByText(item, { exact: true }).click();
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#start-screen')).toBeVisible();
});

test.describe('Menus', () => {
  test('run commands, and leave the shortcuts usable', async ({ page }) => {
    await page.click('[data-example="star"]');
    await expect(nodeCount(page)).toContainText('61 nodes');

    await chooseItem(page, 'File', 'New');
    await expect(nodeCount(page)).toContainText('0 nodes');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(nodeCount(page)).toContainText('61 nodes');

    await chooseItem(page, 'Edit', 'Add edge');
    await expect(page.locator('#tool-bar [data-command="tool.edge"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('v');
    await expect(page.locator('#tool-bar [data-command="tool.vertex"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('open the section with the settings', async ({ page }) => {
    await chooseItem(page, 'Generate', 'Random walk settings…');
    await expect(page.locator('#randomWalkStepSize')).toBeFocused();
    await chooseItem(page, 'Tools', 'Merge edges by colour…');
    await expect(page.locator('#mergeConnectionColor')).toBeVisible();
    await expect(page.locator('#randomWalkStepSize')).toBeHidden();
  });

  test('close with Escape, which keeps the selection', async ({ page }) => {
    await page.click('#startBlankButton');
    await page.locator('#canvas').click({ position: { x: 100, y: 100 } });
    await page.keyboard.press('s');
    await page.locator('#canvas').click({ position: { x: 100, y: 100 } });
    const summary = page.locator('#selection-summary');
    await expect(summary).toHaveText('1 vertex selected');

    await openMenu(page, 'File');
    await expect(page.getByRole('menu', { name: 'File' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu', { name: 'File' })).toBeHidden();

    await page.keyboard.press('ControlOrMeta+e');
    await expect(page.locator('#exportDialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#exportDialog')).toBeHidden();
    await expect(summary).toHaveText('1 vertex selected');
  });
});

test.describe('Export', () => {
  test('downloads an image of the chosen size', async ({ page }) => {
    await page.click('[data-example="linear-chain"]');
    await chooseItem(page, 'File', 'Export image…');
    await page.selectOption('#exportPreset', 'slide');
    await expect(page.locator('#exportSize')).toHaveText('1920 × 1036 px');

    const downloadPromise = page.waitForEvent('download');
    await page.click('#exportDownloadButton');
    expect((await downloadPromise).suggestedFilename()).toBe('polymer-graph-sketch.png');
    await expect(page.locator('.toast')).toContainText('Exported as PNG');
    await expect(page.locator('#exportDialog')).toBeHidden();
  });

  test('remembers the choices, and leads to the citation', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+e');
    await page.locator('label[for="exportFormatSvg"]').click();
    await page.keyboard.press('Escape'); // not used, thus not remembered
    await page.keyboard.press('ControlOrMeta+e');
    await expect(page.locator('#exportFormatPng')).toBeChecked();

    await page.locator('label[for="exportFormatSvg"]').click();
    const downloadPromise = page.waitForEvent('download');
    await page.click('#exportDownloadButton');
    expect((await downloadPromise).suggestedFilename()).toBe('polymer-graph-sketch.svg');
    await page.reload();
    await page.keyboard.press('ControlOrMeta+e');
    await expect(page.locator('#exportFormatSvg')).toBeChecked();

    await page.click('#exportCiteButton');
    await expect(page.locator('#exportDialog')).toBeHidden();
    await expect(page.locator('#citationBibTeX')).toContainText('@misc{');
  });

  test('copies to the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('[data-example="linear-chain"]');
    await page.click('#exportMenuButton');
    await page.locator('#export-menu').getByText('Copy as SVG').click();
    await expect(page.locator('.toast')).toContainText('Copied as SVG');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('<svg');
  });
});

test('loads examples, asking only if there is something to replace', async ({ page }) => {
  let questions = 0;
  page.on('dialog', (dialog) => {
    questions++;
    void dialog.accept();
  });
  await page.click('[data-example="network"]');
  await expect(page.locator('#start-screen')).toBeHidden();
  await expect(nodeCount(page)).toContainText('174 nodes');
  expect(questions).toBe(0);

  await chooseItem(page, 'Generate', 'Examples…');
  await page.locator('#examplesDialog [data-example="star"]').click();
  await expect(nodeCount(page)).toContainText('61 nodes');
  await expect(page.locator('#examplesDialog')).toBeHidden();
  expect(questions).toBe(1);

  // Saved shortly after, without waiting for leaving the page
  await expect(page.locator('#save-status')).toHaveText('Saved');
  await page.reload();
  await expect(nodeCount(page)).toContainText('61 nodes');
  await expect(page.locator('#start-screen')).toBeHidden();
});

test('lets you draw next to the start screen', async ({ page }) => {
  await page.locator('#canvas').click({ position: { x: 30, y: 30 } });
  await expect(nodeCount(page)).toContainText('1 node');
  await expect(page.locator('#start-screen')).toBeHidden();
});

test.describe('Narrow window', () => {
  test.use({ viewport: { width: 420, height: 800 } });

  test('can scroll to both sides of the canvas, but not the page', async ({ page }) => {
    await page.click('#startBlankButton');
    const scrollTo = (left: number) =>
      page.locator('#canvas-viewport').evaluate((element, x) => {
        element.scrollLeft = x;
        const area = element.getBoundingClientRect();
        const canvas = document.getElementById('canvas')!.getBoundingClientRect();
        return { left: canvas.left - area.left, right: area.right - canvas.right };
      }, left);
    expect((await scrollTo(0)).left).toBeGreaterThanOrEqual(0);
    expect((await scrollTo(10000)).right).toBeGreaterThanOrEqual(0);

    const overflow = await page.evaluate(() => {
      const { scrollWidth, scrollHeight } = document.documentElement;
      return [scrollWidth - window.innerWidth, scrollHeight - window.innerHeight];
    });
    expect(overflow).toEqual([0, 0]);
  });

  test('shows the panel only on demand, with all menus and tools in reach', async ({ page }) => {
    await expect(page.locator('#side-panel')).toBeHidden();
    await page.click('#sidePanelButton');
    await expect(page.locator('#vertexRadius')).toBeInViewport();
    for (const element of await page.locator('.menu-toggle, #tool-bar button').all()) {
      await expect(element).toBeInViewport({ ratio: 1 });
    }
  });
});

test('the panel follows the selection and the tool', async ({ page }) => {
  await page.click('#startBlankButton');
  const canvas = page.locator('#canvas');
  const radius = page.locator('#vertexRadius');
  await expect(page.locator('#vertexStyleFields legend')).toHaveText('New vertices');
  await radius.fill('20');
  await radius.press('Enter');
  await canvas.click({ position: { x: 100, y: 100 } });
  // New vertices are selected
  await expect(page.locator('#vertexStyleFields legend')).toHaveText('Selected vertex');
  await radius.fill('15');
  await radius.press('Enter');
  await canvas.click({ position: { x: 200, y: 100 } });
  await expect(radius).toHaveValue('20');

  await page.keyboard.press('s');
  await canvas.click({ position: { x: 300, y: 300 } });
  await expect(page.locator('#vertexStyleFields')).toBeHidden();
  await expect(page.locator('#canvasWidth')).toBeVisible();
  await canvas.click({ position: { x: 100, y: 100 } });
  await expect(page.locator('#vertexStyleFields legend')).toHaveText('Selected vertex');
  await expect(radius).toHaveValue('15');
  await expect(page.locator('#canvasWidth')).toBeHidden();
  await expect(page.locator('#edgeStyleFields')).toBeHidden();

  // The style of the next edge can be chosen although its first vertex is selected
  await page.keyboard.press('e');
  await expect(page.locator('#edgeStyleFields legend')).toHaveText('New edges');
  await page.fill('#lineWidth', '7');
  await page.locator('#lineWidth').press('Enter');
  await expect(page.locator('#lineWidth')).toHaveValue('7');
});
