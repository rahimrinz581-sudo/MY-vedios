import { chromium } from 'playwright';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const DURATION = 15.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION);

async function main() {
  console.log(`Starting render: ${WIDTH}x${HEIGHT} @ ${FPS}fps (${DURATION}s = ${TOTAL_FRAMES} frames)`);
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });

  const fileUrl = 'file://' + path.join(__dirname, 'index.html');
  await page.goto(fileUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);

  const ffmpeg = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'png',
    '-r', String(FPS),
    '-i', '-',
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    'output.mp4'
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  for (let i = 0; i < TOTAL_FRAMES; i++) {
    const t = i / FPS;
    await page.evaluate((time) => window.seek(time), t);
    const png = await page.screenshot({ type: 'png' });
    if (!ffmpeg.stdin.write(png)) {
      await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
    }
    if (i % 60 === 0) console.log(`Rendered frame ${i}/${TOTAL_FRAMES} (t=${t.toFixed(2)}s)`);
  }

  ffmpeg.stdin.end();
  await new Promise((resolve, reject) => {
    ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
  await browser.close();
  console.log('Done! Saved output.mp4');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
