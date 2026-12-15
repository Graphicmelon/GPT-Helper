import { build } from 'esbuild';
import { mkdir, copyFile, readFile } from 'node:fs/promises';
await mkdir('dist/icons', { recursive: true });
await build({ entryPoints: ['src/content.js', 'src/background.js'], bundle: true, outdir: 'dist', format: 'iife', target: 'chrome120', loader: { '.css': 'text' }, legalComments: 'eof' });
const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
for (const [size, file] of Object.entries({...manifest.icons, ...manifest.action.default_icon})) {
  const png = await readFile('src/' + file);
  if (png.readUInt32BE(16) !== Number(size) || png.readUInt32BE(20) !== Number(size)) {
    throw new Error(`Unexpected icon dimensions: ${file}`);
  }
  await copyFile('src/' + file, 'dist/' + file);
}
await copyFile('manifest.json', 'dist/manifest.json');
console.log('扩展已构建到 dist/');
