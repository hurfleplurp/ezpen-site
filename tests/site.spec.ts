import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { publicHttpsUrl } from '../src/urls';

test('offline editor privacy policy is linked and accessible', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page).toHaveURL(/\/ezpen-privacy\.html$/);
  await expect(page.getByRole('heading', { name: 'ezPen privacy policy' })).toBeVisible();
  await expect(page.getByText('This policy covers the free, offline Windows edition', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'admin@ezpen.ink' })).toHaveAttribute('href', 'mailto:admin@ezpen.ink');
});

test('web logos preserve the complete original silhouette with transparent margins', async ({ page }) => {
  await page.goto('/');
  for (const [original, asset] of [['ezPenMaster.png', 'ezpen.png'], ['ezPenMaster_white.png', 'ezpen-white.png']]) {
    const result = await page.evaluate(async ({ original, asset }) => {
      const load = async (src: string): Promise<HTMLImageElement> => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image;
      };
      const source = await load(`/Logos/${original}`);
      const web = await load(`/brand/${asset}`);
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image comparison context unavailable.');
      context.drawImage(source, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = source.width, top = source.height, right = 0, bottom = 0;
      for (let y = 0; y < source.height; y++) {
        for (let x = 0; x < source.width; x++) {
          if (pixels[(y * source.width + x) * 4 + 3] > 0) {
            left = Math.min(left, x); top = Math.min(top, y);
            right = Math.max(right, x); bottom = Math.max(bottom, y);
          }
        }
      }
      canvas.width = 272;
      canvas.height = 198;
      context.drawImage(source, left, top, right - left + 1, bottom - top + 1, 8, 8, 256, 181);
      const expected = context.getImageData(0, 0, 272, 198).data;
      context.clearRect(0, 0, 272, 198);
      context.drawImage(web, 0, 0);
      const actual = context.getImageData(0, 0, 272, 198).data;
      let mismatches = 0, edgeInk = 0;
      for (let y = 0; y < 198; y++) {
        for (let x = 0; x < 272; x++) {
          const alpha = (y * 272 + x) * 4 + 3;
          if ((expected[alpha] > 127) !== (actual[alpha] > 127)) mismatches++;
          if ((x < 4 || x >= 268 || y < 4 || y >= 194) && actual[alpha] > 0) edgeInk++;
        }
      }
      return { mismatchRatio: mismatches / (272 * 198), edgeInk };
    }, { original, asset });
    expect(result.mismatchRatio, `${asset} must match the full original artwork`).toBeLessThan(.025);
    expect(result.edgeInk, `${asset} must have unclipped transparent margins`).toBe(0);
  }
});

test('page loads cleanly, navigation works, and the public download is offered', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveTitle('ezPen - the Best Infinite Canvas');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'ezPen - the Best Infinite Canvas');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Easyis better.');
  await page.getByRole('link', { name: 'Get ezPen' }).click();
  await expect(page).toHaveURL(/#download$/);
  await expect(page.getByRole('link', { name: 'Download ezPen' })).toHaveAttribute('href', 'https://github.com/hurfleplurp/ezPen-releases/releases/latest/download/ezPen-offline.exe');
  const onlineButton = page.locator('#online-button');
  await expect(onlineButton).toBeVisible();
  await expect(onlineButton).toHaveText('ezPen Online');
  expect(await onlineButton.evaluate(el => el.tagName)).toBe('BUTTON');
  await expect(onlineButton).not.toHaveAttribute('href');
  await onlineButton.click();
  await expect(page).toHaveURL(/#download$/);
  await expect(page.getByRole('link', { name: 'SHA-256 checksums' })).toHaveAttribute('href', 'https://github.com/hurfleplurp/ezPen-releases/releases/latest/download/SHA256SUMS.txt');
  await expect(page.locator('#download-version')).toBeVisible();
  await expect(page.locator('#download-version')).toHaveText(/v0\.4\.1/);
  await expect(page.locator('#download-size')).toBeVisible();
  await expect(page.locator('#download-size')).toHaveText(/~3\.3 MB/);
  await expect(page.locator('#download-action a')).toHaveCount(2);
  await expect(page.locator('a[href*="ezPen.exe"]')).toHaveCount(0);
  const brokenImages = await page.locator('img').evaluateAll(images =>
    images.filter(image => !image.complete || image.naturalWidth === 0).map(image => image.src));
  expect(brokenImages).toEqual([]);
  expect(errors).toEqual([]);
});

test('hero displays the supplied artwork without a browser drawing imitation', async ({ page }) => {
  await page.goto('/');
  const hero = page.locator('.product-figure img');
  await expect(hero).toBeVisible();
  await expect(hero).toHaveAttribute('src', '/ezpen-main.png?v=d6c1e6f0');
  await expect(hero).toHaveAttribute('width', '1229');
  await expect(hero).toHaveAttribute('height', '768');
  expect(await hero.evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight })))
    .toEqual({ width: 1229, height: 768 });
  await expect(page.getByText('Your ezPen capture goes here.')).toHaveCount(0);
  await expect(page.locator('.product-media-placeholder')).toHaveCount(0);
  await expect(page.locator('canvas, .sketch-toolbar, .board-art, #drawing-status')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /ink|undo drawing|redo drawing|clear your drawing/i })).toHaveCount(0);
  await expect(page.getByText('Try a scribble.', { exact: false })).toHaveCount(0);
});

test('default release links work without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:4178/');
    await expect(page.getByRole('link', { name: 'Download ezPen' })).toHaveAttribute('href', 'https://github.com/hurfleplurp/ezPen-releases/releases/latest/download/ezPen-offline.exe');
    await expect(page.locator('#online-button')).toHaveText('ezPen Online');
    await expect(page.getByRole('link', { name: 'SHA-256 checksums' })).toHaveAttribute('href', 'https://github.com/hurfleplurp/ezPen-releases/releases/latest/download/SHA256SUMS.txt');
    await expect(page.locator('#download-version')).toHaveText(/v0\.4\.1/);
    await expect(page.locator('#download-size')).toHaveText(/~3\.3 MB/);
  } finally {
    await context.close();
  }
});

test('configured public download, checksum, release notes and canonical URL are wired', async ({ page }) => {
  await page.goto('http://127.0.0.1:4179/');
  await expect(page.getByText('Windows release in preparation')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Download ezPen' })).toHaveAttribute('href', 'https://downloads.example.com/ezPen.exe');
  await expect(page.locator('#download-version')).toHaveCount(0);
  await expect(page.locator('#download-size')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'SHA-256 checksums' })).toHaveAttribute('href', 'https://downloads.example.com/SHA256SUMS.txt');
  await expect(page.getByRole('link', { name: 'Release notes' })).toHaveAttribute('href', 'https://example.com/releases');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://example.com/');
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', 'https://example.com/');
});

test('a custom download does not retain the default checksum', async ({ page }) => {
  await page.goto('http://127.0.0.1:4181/');
  await expect(page.getByRole('link', { name: 'Download ezPen' })).toHaveAttribute('href', 'https://downloads.example.com/ezPen.exe');
  await expect(page.getByRole('link', { name: 'SHA-256 checksums' })).toHaveCount(0);
  await expect(page.locator('#download-size')).toHaveCount(0);
});

test('download configuration rejects unsafe or malformed links', () => {
  expect(publicHttpsUrl(undefined, 'download')).toBeNull();
  expect(publicHttpsUrl('  ', 'download')).toBeNull();
  expect(publicHttpsUrl(' https://example.com/app.exe ', 'download')).toBe('https://example.com/app.exe');
  for (const url of ['http://example.com/app.exe', 'javascript:alert(1)', 'https://user:password@example.com/app.exe', 'not a URL']) {
    expect(() => publicHttpsUrl(url, 'download')).toThrow();
  }
});

test('the pens and infinite canvas use real application icons', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.pen-shelf li')).toHaveText(['Fineliner', 'Pencil', 'Paintbrush', 'Marker', 'Chalk', 'Chalk marker']);
  expect(await page.locator('.pen-shelf img[src^="/icons/"]').evaluateAll(images => images.map(image => image.getAttribute('src'))))
    .toEqual(['/icons/fineliner.png', '/icons/pencil.png', '/icons/brush.png', '/icons/marker.png', '/icons/chalk.png', '/icons/chalk_marker.png']);
  expect(await page.locator('.feature-icon img').evaluateAll(images => images.map(image => image.getAttribute('src'))))
    .toEqual(['/icons/fit-all.png', '/icons/glass.svg', '/icons/timeline.png', '/icons/fineliner.png']);
  const icons = await page.locator('img[src^="/icons/"]').evaluateAll(images => images.map(image => ({
    loaded: image.complete && image.naturalWidth > 0,
    ratio: image.naturalWidth / image.naturalHeight,
    expectedRatio: Number(image.getAttribute('width')) / Number(image.getAttribute('height')),
  })));
  expect(icons).toHaveLength(10);
  for (const icon of icons) {
    expect(icon.loaded).toBe(true);
    expect(icon.ratio).toBeCloseTo(icon.expectedRatio, 3);
  }
  await expect(page.locator('#pen-art, [role="tablist"]')).toHaveCount(0);
});

test('feature highlights have the requested order and updated copy', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.essentials .feature h2')).toHaveText([
    'Room for everything.', 'Like Glass', 'Watch it back.', 'Native pen support.', 'Draw together.', 'Agent access.',
  ]);
  await expect(page.getByRole('heading', { name: 'Change your mind.' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'That colour. Anywhere.' })).toHaveCount(0);
  await expect(page.locator('.essentials .feature').first().locator('p'))
    .toHaveText('Genuinely infinite canvas. Double-tap Ctrl brings everything into focus.');
});

test('infinite canvas highlight plays the supplied looping APNG', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const feature = page.locator('.essentials .feature').first();
  await expect(feature.getByRole('heading', { name: 'Room for everything.' })).toBeVisible();
  await expect(feature.locator('p')).toHaveText('Genuinely infinite canvas. Double-tap Ctrl brings everything into focus.');
  const image = feature.locator('.feature-image img');
  await expect(image).toHaveAttribute('src', '/screenshots/infinite-canvas.apng');
  await expect(image).toBeVisible();
  expect(await image.evaluate(element => element.currentSrc)).toContain('/screenshots/infinite-canvas.apng');
  const response = await request.get('/screenshots/infinite-canvas.apng');
  expect(response.ok()).toBe(true);
  const bytes = await response.body();
  const animationControl = bytes.indexOf(Buffer.from('acTL'));
  expect(animationControl).toBeGreaterThan(0);
  expect(bytes.readUInt32BE(animationControl + 4)).toBe(47);
  expect(bytes.readUInt32BE(animationControl + 8)).toBe(0);
  const media = await image.boundingBox();
  const text = await feature.locator('.feature-content').boundingBox();
  if (!media || !text) throw new Error('Missing infinite canvas feature layout.');
  expect(media.x + media.width).toBeLessThan(text.x);
  await image.scrollIntoViewIfNeeded();
  const firstFrame = await image.screenshot();
  await page.waitForTimeout(1500);
  expect(await image.screenshot()).not.toEqual(firstFrame);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(image).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => image.evaluate(element => element.currentSrc)).toContain('/screenshots/infinite-canvas-poster.png');
});

test('undo timeline highlight plays the supplied looping APNG in an alternating layout', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const feature = page.locator('.feature-timeline');
  await expect(feature.getByRole('heading', { name: 'Watch it back.' })).toBeVisible();
  await expect(feature.locator('p')).toHaveText('The undo timeline lets you go back to any point in time instantly. Press play and watch back the creative process.');
  const image = feature.locator('.feature-image img');
  await expect(image).toHaveAttribute('src', '/screenshots/undo-timeline.apng');
  await expect(image).toBeVisible();
  expect(await image.evaluate(element => element.currentSrc)).toContain('/screenshots/undo-timeline.apng');
  const response = await request.get('/screenshots/undo-timeline.apng');
  expect(response.ok()).toBe(true);
  const bytes = await response.body();
  const animationControl = bytes.indexOf(Buffer.from('acTL'));
  expect(animationControl).toBeGreaterThan(0);
  expect(bytes.readUInt32BE(animationControl + 4)).toBe(300);
  expect(bytes.readUInt32BE(animationControl + 8)).toBe(0);
  const media = await image.boundingBox();
  const text = await feature.locator('.feature-content').boundingBox();
  if (!media || !text) throw new Error('Missing timeline feature layout.');
  expect(media.x + media.width).toBeLessThan(text.x);
  await image.scrollIntoViewIfNeeded();
  const firstFrame = await image.screenshot();
  await page.waitForTimeout(1500);
  expect(await image.screenshot()).not.toEqual(firstFrame);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(image).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => image.evaluate(element => element.currentSrc)).toContain('/screenshots/undo-timeline-poster.png');
});

test('Like Glass highlight plays the supplied looping APNG', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const feature = page.locator('.feature-passthrough');
  await expect(feature.getByRole('heading', { name: 'Like Glass', exact: true })).toBeVisible();
  await expect(feature.locator('p')).toHaveText('Annotate anything on your desktop. Full pass-through with a single keystroke.');
  const image = feature.locator('.feature-image img');
  await expect(image).toHaveAttribute('src', '/screenshots/desktop-passthrough.apng');
  await expect(image).toBeVisible();
  expect(await image.evaluate(element => ({ src: element.currentSrc, width: element.naturalWidth, height: element.naturalHeight })))
    .toMatchObject({ src: expect.stringContaining('/screenshots/desktop-passthrough.apng'), width: 953, height: 528 });
  const response = await request.get('/screenshots/desktop-passthrough.apng');
  expect(response.ok()).toBe(true);
  const bytes = await response.body();
  const animationControl = bytes.indexOf(Buffer.from('acTL'));
  expect(animationControl).toBeGreaterThan(0);
  expect(bytes.readUInt32BE(animationControl + 4)).toBe(264);
  expect(bytes.readUInt32BE(animationControl + 8)).toBe(0);
  const media = await image.boundingBox();
  const text = await feature.locator('.feature-content').boundingBox();
  if (!media || !text) throw new Error('Missing Like Glass feature layout.');
  expect(media.x).toBeGreaterThan(text.x + text.width);
  await image.scrollIntoViewIfNeeded();
  const firstFrame = await image.screenshot();
  await page.waitForTimeout(1500);
  expect(await image.screenshot()).not.toEqual(firstFrame);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(image).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => image.evaluate(element => element.currentSrc)).toContain('/screenshots/desktop-passthrough-poster.png');
});

test('native pen highlight shows the supplied artwork and requested copy', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const feature = page.locator('.feature-stylus');
  await expect(feature.getByRole('heading', { name: 'Native pen support.' })).toBeVisible();
  await expect(feature.locator('p')).toHaveText('Full range pressure sensitivity. Zero latency means responsive, natural lines.');
  const image = feature.locator('.feature-image img');
  await expect(image).toHaveAttribute('src', '/screenshots/stylus-feature.png');
  await expect(image).toBeVisible();
  expect(await image.evaluate(element => ({ width: element.naturalWidth, height: element.naturalHeight })))
    .toEqual({ width: 1295, height: 768 });
  const media = await image.boundingBox();
  const text = await feature.locator('.feature-content').boundingBox();
  if (!media || !text) throw new Error('Missing native pen feature layout.');
  expect(media.x).toBeGreaterThan(text.x + text.width);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(image).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('P2P collab highlight calls out ezPen Online in an alternating layout', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const feature = page.locator('.feature-collab');
  await expect(feature.locator('.feature-edition')).toHaveText('ezPen Online');
  await expect(feature.getByRole('heading', { name: 'Draw together.' })).toBeVisible();
  await expect(feature.locator('p').last()).toContainText('peer-to-peer');
  await expect(feature.locator('p').last()).toContainText('ezPen Online');
  const image = feature.locator('.feature-image img');
  await expect(image).toHaveAttribute('src', '/screenshots/p2p-collab.svg');
  await expect(image).toBeVisible();
  const media = await image.boundingBox();
  const text = await feature.locator('.feature-content').boundingBox();
  if (!media || !text) throw new Error('Missing P2P collab feature layout.');
  expect(media.x + media.width).toBeLessThan(text.x);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(image).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Agent access highlight displays MCP copy and two side-by-side equal-height autoplaying videos', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const feature = page.locator('.feature-agent');
  await expect(feature.locator('.feature-edition')).toHaveText('ezPen Online');
  await expect(feature.getByRole('heading', { name: 'Agent access.' })).toBeVisible();
  await expect(feature.locator('p').last()).toContainText('MCP');
  const videos = feature.locator('video');
  await expect(videos).toHaveCount(2);
  for (const src of ['/screenshots/subby_emerge2.mp4', '/screenshots/ezpeniscute_edit.mp4']) {
    const res = await request.head(src);
    expect(res.ok()).toBe(true);
  }
  const attrs = await videos.evaluateAll(elements => elements.map(v => ({
    autoplay: v.hasAttribute('autoplay'),
    muted: v.muted,
    loop: v.loop,
    playsInline: v.playsInline,
    widthAttr: Number(v.getAttribute('width')),
    heightAttr: Number(v.getAttribute('height')),
    source: v.querySelector('source')?.getAttribute('src'),
  })));
  expect(attrs).toEqual([
    { autoplay: true, muted: true, loop: true, playsInline: true, widthAttr: 370, heightAttr: 452, source: '/screenshots/subby_emerge2.mp4' },
    { autoplay: true, muted: true, loop: true, playsInline: true, widthAttr: 828, heightAttr: 452, source: '/screenshots/ezpeniscute_edit.mp4' },
  ]);
  const v1 = await videos.nth(0).boundingBox();
  const v2 = await videos.nth(1).boundingBox();
  const text = await feature.locator('.feature-content').boundingBox();
  if (!v1 || !v2 || !text) throw new Error('Missing Agent access layout bounds.');
  expect(v1.x + v1.width).toBeLessThan(v2.x);
  expect(Math.abs(v1.height - v2.height)).toBeLessThanOrEqual(2);
  expect(v1.x).toBeGreaterThan(text.x + text.width);
  await page.setViewportSize({ width: 390, height: 900 });
  const mv1 = await videos.nth(0).boundingBox();
  const mv2 = await videos.nth(1).boundingBox();
  if (!mv1 || !mv2) throw new Error('Missing mobile video bounds.');
  expect(mv1.x + mv1.width).toBeLessThan(mv2.x);
  expect(Math.abs(mv1.height - mv2.height)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('licensing copy and contact link are displayed clearly', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const licensing = page.locator('.licensing');
  await expect(licensing.getByRole('heading', { name: 'Free for individuals. Built for everyone.' })).toBeVisible();
  await expect(licensing.getByRole('heading', { name: 'For businesses' })).toBeVisible();
  await expect(licensing).toContainText('ezPen is free for personal use. No subscriptions, no accounts, no DRM.');
  await expect(licensing).toContainText('Available as a one-time purchase. No recurring fees.');
  await expect(licensing).toContainText('Both ezPen and ezPen Online are available under commercial and enterprise licensing agreements.');
  const contact = licensing.getByRole('link', { name: 'Contact us' });
  await expect(contact).toHaveAttribute('href', 'mailto:admin@ezpen.ink');
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(contact).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('practical details stay tucked away and open with the keyboard', async ({ page }) => {
  await page.goto('/');
  const question = page.locator('summary').filter({ hasText: 'A few details' });
  await expect(page.getByText('Boards stay on your computer', { exact: false })).not.toBeVisible();
  await question.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Boards stay on your computer', { exact: false })).toBeVisible();
  await expect(page.locator('summary')).toHaveCount(1);
});

for (const width of [768, 1024, 1440]) {
  test(`pen previews expand in place without disappearing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const shelf = page.locator('.pen-shelf');
    const items = shelf.locator('.pen-item');
    await shelf.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    const original = await items.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().width));
    for (let index = 0; index < 6; index++) {
      await items.nth(index).locator('button').hover();
      await expect(items.nth(index)).toHaveClass(/is-active/);
      await expect(shelf.locator('.pen-stroke:visible')).toHaveCount(1);
      await expect(items.nth(index).locator('button')).toHaveAttribute('aria-expanded', 'true');
      await page.waitForTimeout(350);
      const positions = await items.evaluateAll(elements => elements.map(element => {
        const bounds = element.getBoundingClientRect();
        const button = element.querySelector('button')!.getBoundingClientRect();
        const stroke = element.querySelector('.pen-stroke')!.getBoundingClientRect();
        return { x: bounds.x, width: bounds.width, buttonRight: button.right, strokeX: stroke.x, strokeY: stroke.y, strokeHeight: stroke.height };
      }));
      const selected = positions[index];
      expect(selected.strokeX).toBeGreaterThan(selected.buttonRight);
      expect(selected.width).toBeGreaterThan(original[index]);
      for (let other = 0; other < 6; other++) {
        await expect(items.nth(other).locator('button img')).toBeVisible();
        expect(positions[other].width).toBeGreaterThan(0);
        if (other > index) expect(positions[other].x).toBeGreaterThan(selected.strokeX);
      }
      // A stationary pointer and movement into the preview must not lose the selection.
      await page.mouse.move(selected.strokeX + 5, selected.strokeY + selected.strokeHeight / 2);
      await expect(items.nth(index)).toHaveClass(/is-active/);
      const imageStyle = await items.nth(index).locator('.pen-stroke img').evaluate(image => ({
        transform: getComputedStyle(image).transform,
        fit: getComputedStyle(image).objectFit,
      }));
      expect(imageStyle).toEqual({ transform: 'none', fit: 'contain' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.mouse.move(0, 0);
      await expect(shelf).not.toHaveAttribute('data-active');
      await expect(shelf.locator('.pen-stroke:visible')).toHaveCount(0);
      await page.waitForTimeout(350);
      const restored = await items.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().width));
      restored.forEach((value, item) => expect(value).toBeCloseTo(original[item], 0));
    }
    // Entering a gap before selecting a pen must leave the entire shelf visible.
    const first = await items.first().boundingBox();
    const second = await items.nth(1).boundingBox();
    if (!first || !second) throw new Error('Missing pen bounds.');
    await page.mouse.move((first.x + first.width + second.x) / 2, first.y + first.height / 2);
    await expect(shelf.locator('.is-active')).toHaveCount(0);
    for (const button of await shelf.locator('button').all()) await expect(button).toBeVisible();
    await items.nth(1).locator('button').hover();
    await expect(items.nth(1)).toHaveClass(/is-active/);
    await page.waitForTimeout(350);
    await items.last().locator('button').hover();
    await expect(items.last()).toHaveClass(/is-active/);
    await page.waitForTimeout(350);
    const pen = await items.last().locator('button').boundingBox();
    const preview = await items.last().locator('.pen-stroke').boundingBox();
    if (!pen || !preview) throw new Error('Missing expanded pen bounds.');
    await page.mouse.move((pen.x + pen.width + preview.x) / 2, pen.y + pen.height / 2);
    await expect(items.last()).toHaveClass(/is-active/);
    await expect(shelf.locator('.is-active')).toHaveCount(1);
    for (const button of await shelf.locator('button').all()) await expect(button).toBeVisible();
  });
}

test('stroke previews load the real horizontal captures, not the old placeholders', async ({ page }) => {
  await page.goto('/');
  const images = await page.locator('.pen-stroke img').evaluateAll(async elements => {
    return await Promise.all(elements.map(async image => {
      await image.decode();
      return {
        source: image.getAttribute('src'),
        width: image.naturalWidth,
        height: image.naturalHeight,
        declaredWidth: Number(image.getAttribute('width')),
        declaredHeight: Number(image.getAttribute('height')),
      };
    }));
  });
  expect(images.map(image => image.source)).toEqual([
    '/strokes/fineliner_stroke.png', '/strokes/pencil_stroke.png', '/strokes/brush_stroke.png',
    '/strokes/marker_stroke.png', '/strokes/chalk_stroke.png', '/strokes/chalk_marker_stroke.png',
  ]);
  for (const image of images) {
    expect(image.width).toBeGreaterThanOrEqual(420);
    expect(image.width / image.height).toBeGreaterThan(1.9);
    expect(image.declaredWidth).toBe(image.width);
    expect(image.declaredHeight).toBe(image.height);
  }
});

test('pen previews support keyboard and touch without hiding neighbouring pens', async ({ page }) => {
  await page.goto('/');
  const buttons = page.locator('.pen-choice');
  await buttons.first().focus();
  await expect(buttons.first()).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  await expect(buttons.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('.pen-item.is-active')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(buttons.nth(2)).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('link', { name: 'Get ezPen', exact: true }).focus();
  await expect(page.locator('.pen-item.is-active')).toHaveCount(0);
});

test('touch can toggle a horizontal preview on a narrow screen', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4178');
  const button = page.getByRole('button', { name: 'Chalk marker', exact: true });
  await button.tap();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#stroke-chalk-marker')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await button.tap();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await context.close();
});

test('copy stays short, with chalk accents instead of feature essays', async ({ page }) => {
  await page.goto('/');
  const count = await page.locator('body').innerText();
  expect(count.trim().split(/\s+/).length).toBeLessThanOrEqual(395);
  await page.locator('summary').click();
  const expanded = await page.locator('body').innerText();
  expect(expanded.trim().split(/\s+/).length).toBeLessThanOrEqual(475);
  expect(await page.locator('.chalk-line').count()).toBeGreaterThanOrEqual(9);
  await expect(page.locator('body')).toHaveCSS('background-image', /board-grain\.svg/);
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`layout fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.product-figure img[src="/ezpen-main.png?v=d6c1e6f0"]')).toBeVisible();
    for (const icon of await page.locator('.pen-shelf img[src^="/icons/"]').all()) {
      await expect(icon).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('surfaces remain dark and blue-grey under both system preferences', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    expect(await page.locator('html').evaluate(element => getComputedStyle(element).colorScheme)).toBe('dark');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#14171f');
    await expect(page.locator('.brand img').first()).toHaveAttribute('src', '/brand/ezpen-white.png');
    for (const selector of ['html']) {
      const channels = await page.locator(selector).evaluate(element => {
        const values = getComputedStyle(element).backgroundColor.match(/\d+/g);
        if (!values) throw new Error('Missing surface colour.');
        return values.slice(0, 3).map(Number);
      });
      expect(Math.max(...channels), `${selector} must remain dark`).toBeLessThan(80);
      expect(channels[2], `${selector} must use a blue, not green, base`).toBeGreaterThan(channels[1]);
    }
    const palette = await page.locator('html').evaluate(element => {
      const style = getComputedStyle(element);
      return { cyan: style.getPropertyValue('--cyan').trim(), pink: style.getPropertyValue('--pink').trim() };
    });
    expect(palette).toEqual({ cyan: '#60d9ed', pink: '#f28bd5' });
  }
});

test('artwork colors are sampled from the hero and used as accents', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(() => {
    const hero = document.querySelector<HTMLImageElement>('.product-figure img');
    if (!hero || !hero.complete || !hero.naturalWidth) throw new Error('Hero image unavailable.');
    const canvas = document.createElement('canvas');
    canvas.width = hero.naturalWidth;
    canvas.height = hero.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image sampling context unavailable.');
    context.drawImage(hero, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const style = getComputedStyle(document.documentElement);
    const tokens = ['--art-purple', '--art-magenta', '--art-cyan', '--art-yellow']
      .map(name => style.getPropertyValue(name).trim());
    const found = tokens.map(token => {
      const rgb = token.match(/[0-9a-f]{2}/gi)?.map(channel => parseInt(channel, 16));
      if (!rgb || rgb.length !== 3) throw new Error(`Invalid color token: ${token}`);
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === rgb[0] && pixels[i + 1] === rgb[1] && pixels[i + 2] === rgb[2] && pixels[i + 3] === 255) return true;
      }
      return false;
    });
    const featureMarks = Array.from(document.querySelectorAll('.essentials .feature-mark'))
      .map(mark => getComputedStyle(mark).color);
    return { tokens, found, featureMarks };
  });
  expect(result.tokens).toEqual(['#8a1bff', '#ec2dff', '#00e7e7', '#f1f907']);
  expect(result.found).toEqual([true, true, true, true]);
  expect(result.featureMarks).toEqual(['rgb(0, 231, 231)', 'rgb(236, 45, 255)', 'rgb(138, 27, 255)', 'rgb(241, 249, 7)', 'rgb(0, 231, 231)', 'rgb(236, 45, 255)']);
  await expect(page.locator('.hero-underline')).toHaveCSS('color', 'rgb(236, 45, 255)');
  await expect(page.locator('.button-primary').first()).toHaveCSS('background-color', 'rgb(0, 231, 231)');
});

test('desktop and mobile meet automated WCAG AA checks', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.locator('summary').first().click();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(result.violations).toEqual([]);
  }
});
