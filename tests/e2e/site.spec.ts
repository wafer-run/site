import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

test('the landing page runs the example block', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');

  const input = page.getByLabel('Input');
  const output = page.locator('#demo-output');
  // The output in the HTML, before any code runs, is what the block returns.
  const shipped = await output.textContent();
  const original = await input.inputValue();
  await input.fill('{"text": "Clear in, Clear out"}');
  await expect(output).toHaveText('{"slug":"clear-in-clear-out"}');
  await input.fill(original);
  await expect(output).toHaveText(shipped!);

  await input.fill('{}');
  await expect(output).toContainText('missing field `text`');
  await input.fill(JSON.stringify({ text: 'long '.repeat(20000) }));
  await expect(output).toContainText('long-long');
  expect(errors).toEqual([]);
});

test('the block size on the landing page is true', async ({ page }) => {
  const wasm = readFileSync('public/examples/slugify/block.wasm');
  const kb = (bytes: Buffer) => `${Math.round(bytes.length / 1000)} KB`;
  await page.goto('/');
  await expect(page.locator('#block-size')).toHaveText(
    `${kb(wasm)}, or ${kb(gzipSync(wasm, { level: 9 }))} compressed`);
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
