// Captures app screens (running on the invented demo data) for the video. Needs the preview "listner-demo" on :5190.
// Usage: PW_DIR=<folder with playwright installed> CHROME=<browser path> node demo-video/capture.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(process.env.PW_DIR + '/');
const { chromium } = require('playwright');
const shots = fileURLToPath(new URL('./shots/', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'he-IL' });
const go = async (hash) => {
  await page.goto('http://localhost:5190/' + hash);
  await page.waitForTimeout(2500);
};
// 1. the day: timeline, flags, transcript
await go('#/demo1');
await page.getByRole('button', { name: /להתחיל מההתחלה/ }).click().catch(() => {});
await page.waitForTimeout(600);
await page.screenshot({ path: shots + 'main.png' });
// 2. only the safety flag, opened
await page.locator('.chip', { hasText: 'חשש לבטיחות' }).click();
await page.waitForTimeout(500);
await page.locator('.flag-list .flag-main').first().click();
await page.waitForTimeout(1500);
await page.screenshot({ path: shots + 'danger.png' });
// 3. the child's name in the transcript
await page.locator('.chip', { hasText: 'חשש לבטיחות' }).click();
await page.locator('.chip', { hasText: 'הילד/ה שלך' }).click();
await page.getByLabel('חיפוש בתמלול').fill('נועה');
await page.waitForTimeout(800);
await page.screenshot({ path: shots + 'name.png' });
// 4. everything you marked
await go('#/marks');
await page.getByText('כל השמורים').click();
await page.waitForTimeout(500);
await page.screenshot({ path: shots + 'marks.png' });
await browser.close();
