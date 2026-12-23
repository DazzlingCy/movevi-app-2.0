import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const [source, folder, mode] = process.argv.slice(2);
if (!source || !folder) throw new Error('Expected source.png and output directory');
const { chromium } = createRequire(import.meta.url)('playwright');
const src = 'data:image/png;base64,' + readFileSync(source).toString('base64');
const bundle = buildSync({
  entryPoints: [fileURLToPath(new URL('./office.mjs', import.meta.url))],
  bundle: true, write: false,
}).outputFiles[0].text;
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
  await page.addScriptTag({ content: bundle });
  await page.evaluate(src => window.init(src), src);
  const fps = 30, frames = fps * 8;
  const render = async n => Buffer.from(await page.evaluate(t => window.frame(t), n/frames), 'base64');
  if (mode === '--samples') {
    for (const n of [0, 60, 120, 180]) writeFileSync(join(folder, n + '.jpg'), await render(n));
  } else {
    const film = join(folder, 'desk-break.mp4');
    const encoder = spawn('ffmpeg', [
      '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
      '-an', '-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-pix_fmt', 'yuv420p',
      '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709', '-colorspace', 'bt709',
      '-color_trc', 'bt709', '-color_primaries', 'bt709', '-movflags', '+faststart', '-y', film,
    ], {stdio: ['pipe', 'ignore', 'inherit']});
    const done = once(encoder, 'exit');
    try {
      for (let n = 0; n < frames; n++) {
        if (!encoder.stdin.write(await render(n))) await once(encoder.stdin, 'drain');
      }
    } finally {
      encoder.stdin.end();
    }
    if ((await done)[0] !== 0) throw new Error('Film encoding failed');
    execFileSync('ffmpeg', ['-v','error','-i',film,'-frames:v','1','-quality','88','-y',join(folder,'desk-break.webp')]);
  }
} finally {
  await browser.close();
}
