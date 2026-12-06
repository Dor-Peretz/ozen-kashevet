// Renders video.html to frames, makes the soundtrack, and joins them into the MP4.
// Usage: PW_DIR=<folder with playwright> CHROME=<browser path> node demo-video/render.mjs [--stills 1,5,12]
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(process.env.PW_DIR + '/');
const { chromium } = require('playwright');
const dir = path.dirname(fileURLToPath(import.meta.url));
const FPS = 30;
const stillsArg = process.argv.indexOf('--stills');
const stills = stillsArg > 0 ? process.argv[stillsArg + 1].split(',').map(Number) : null;

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(dir, 'video.html')).href);
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
const duration = await page.evaluate(() => window.DURATION);

const framesDir = path.join(dir, 'frames');
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir);
const times = stills ?? Array.from({ length: Math.round(duration * FPS) }, (_, i) => i / FPS);
for (const [i, t] of times.entries()) {
  await page.evaluate((t) => window.render(t), t);
  await page.screenshot({ path: path.join(framesDir, stills ? `still-${t}.png` : `${String(i).padStart(5, '0')}.jpg`), ...(stills ? {} : { type: 'jpeg', quality: 94 }) });
  if (!stills && i % 150 === 0) console.log(`frame ${i}/${times.length}`);
}
await browser.close();
if (stills) process.exit(0);

execFileSync('node', [path.join(dir, 'soundtrack.mjs'), path.join(dir, 'soundtrack.wav'), String(duration)], { stdio: 'inherit' });
const outFile = path.join(dir, 'ozen-kashevet-linkedin.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(framesDir, '%05d.jpg'), '-i', path.join(dir, 'soundtrack.wav'),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', outFile], { stdio: 'inherit' });
console.log('video:', outFile);
