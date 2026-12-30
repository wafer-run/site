import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BLOCKS = ['slugify', 'link', 'qr-code'];

test('the landing page runs its blocks', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');

  const input = page.getByLabel('Input text');
  const values = page.locator('#chain .value');
  // The values in the HTML, before any code runs, are what the blocks return.
  const shipped = await values.allTextContents();
  const original = await input.inputValue();
  await input.fill('Clear in, Clear out');
  await expect(values).toHaveText(['clear-in-clear-out', 'clear-in-clear-out', 'https://example.com/clear-in-clear-out', '', '']);
  await input.fill(original);
  await expect(values).toHaveText(shipped);
  await input.fill('');
  await expect(values).toHaveText(['""', '""', 'https://example.com/', '', '']);
  expect(errors).toEqual([]);
});

for (const [name, width] of [['row', 1440], ['column', 390]] as const) {
  test(`blocks connect and disconnect (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const chain = page.locator('#chain');
    const caption = page.locator('#chain-caption');
    const code = page.getByAltText('QR code for the link');

    await page.getByRole('button', { name: 'qr-code' }).press('Enter');
    await expect(caption).toContainText('slugify, link and qr-code ran');
    await expect(code).toBeVisible();
    await expect(chain.locator('.loose')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // Taking one off takes everything after it, and empties their slots.
    await page.getByRole('button', { name: 'link' }).click();
    await expect(caption).toContainText('slugify ran');
    await expect(chain.locator('.value')).toHaveText(['hello-wafer-world', '', '', '', '']);
    await expect(code).toBeHidden();

    await page.getByRole('button', { name: 'slugify' }).click();
    await expect(caption).toContainText('Nothing is connected');
    await page.getByRole('button', { name: 'link' }).click();
    await expect(code).toBeVisible();
  });
}

test('a block can be dragged onto the chain and off it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const block = page.getByRole('button', { name: 'qr-code' });
  const loose = page.locator('#chain .loose');
  const drag = async (dx: number, dy: number) => {
    const box = (await block.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + 20];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
  };
  await drag(-40, -32);
  await expect(page.getByAltText('QR code for the link')).toBeVisible();
  await expect(loose).toHaveCount(0);
  await drag(90, 60);
  await expect(loose).toHaveCount(2);
  await expect(page.locator('#chain-caption')).toContainText('slugify and link ran');
});

test('a nudge, or editing the text, leaves the chain as it is', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const values = page.locator('#chain .value');
  const before = await values.allTextContents();
  const unchanged = async () => {
    await expect(page.locator('#chain .loose')).toHaveCount(2); // qr-code and its result
    await expect(values).toHaveText(before);
  };
  const press = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
  };

  const link = (await page.getByRole('button', { name: 'link' }).boundingBox())!;
  await press({ x: link.x + 10, y: link.y + 10 }, { x: link.x + 22, y: link.y + 10 });
  await unchanged();

  // Selecting the text past the end of its field, then clicking around it.
  const input = page.getByLabel('Input text');
  const field = (await input.boundingBox())!;
  const middle = field.y + field.height / 2;
  await press({ x: field.x + 5, y: middle }, { x: field.x + field.width + 5, y: middle });
  await unchanged();
  await page.mouse.click(field.x - 6, middle);
  await expect(input).toBeFocused();
  await page.getByText('Input text').click();
  await unchanged();
});

test('a block that cannot be loaded says so, and works on the next try', async ({ page }) => {
  await page.route('**/link/block.wasm', (route) => route.abort());
  await page.goto('/');
  const input = page.getByLabel('Input text');
  await input.fill('One');
  await expect(page.locator('#chain-caption')).toHaveText('link failed: it could not be downloaded.');
  await expect(page.locator('#chain .value')).toHaveText(['one', 'one', '', '', '']);
  await page.unroute('**/link/block.wasm');
  await input.fill('Two');
  await expect(page.locator('#chain .value')).toHaveText(['two', 'two', 'https://example.com/two', '', '']);
});

test('what the landing page says about its blocks is true', async ({ page }) => {
  // Compressors differ by a few bytes, so a stated size may be off by one.
  const expectKb = (text: string, bytes: Buffer) =>
    expect(Math.abs(parseInt(text) - bytes.length / 1000), text).toBeLessThan(1);
  await page.goto('/');
  for (const name of BLOCKS) {
    const wasm = readFileSync(`public/examples/${name}/block.wasm`);
    const zipped = gzipSync(wasm, { level: 9 });
    const tests = readdirSync(`examples/${name}/tests`).filter((f) => f.endsWith('.expected.json'));
    const [passing, size] = await page.locator(`[data-name="${name}"] .meta span`).allTextContents();
    expect(passing).toBe(`${tests.length} tests pass`);
    expect(size).toMatch(/^\d+ KB gzipped$/);
    expectKb(size, zipped);
    if (name === 'slugify') {
      const [raw, compressed] = (await page.locator('#block-size').innerText()).split(', or ');
      expectKb(raw, wasm);
      expectKb(compressed, zipped);
    }
  }
});

test('every internal link and asset resolves', async ({ page, request }) => {
  const seen = new Set<string>(['/']);
  for (const path of seen) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    if (!response.headers()['content-type']?.includes('text/html')) continue;
    await page.goto(path);
    const links = await page.$$eval('[href], [src]', (els) =>
      els.map((e) => e.getAttribute('href') ?? e.getAttribute('src')!));
    for (const link of links) if (link.startsWith('/')) seen.add(link.split('#')[0]);
    if (path.startsWith('/docs')) {
      await expect(page.locator('.docs-nav [aria-current]')).toHaveAttribute('href', path);
      await expect(page.locator('h1')).toHaveCount(1);
    }
  }
  expect([...seen].filter((p) => p.startsWith('/docs')).length).toBe(11);
});

for (const [from, to] of [
  ['/playground', '/'],
  ['/registry', '/docs/cli'],
  ['/registry/', '/docs/cli'],
  ['/docs/quick-start', '/docs'],
  ['/docs/api-sdk/', '/docs/creating-a-block'],
]) {
  test(`${from} redirects to ${to}`, async ({ page }) => {
    const response = await page.goto(from);
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(to);
  });
}

test('an unknown page answers 404 with a way back', async ({ page }) => {
  const response = await page.goto('/docs/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Read the docs' })).toBeVisible();
});

test('the quick start downloads are served', async ({ request }) => {
  for (const file of ['lib.rs', 'tests/title.json', 'tests/title.expected.json', 'tests/missing-text.json', 'tests/missing-text.expected.json']) {
    expect((await request.get(`/examples/slugify/${file}`)).status(), file).toBe(200);
  }
});

test('no page scrolls sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/', '/docs', '/docs/creating-a-block', '/docs/built-in-blocks']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(360);
  }
});
