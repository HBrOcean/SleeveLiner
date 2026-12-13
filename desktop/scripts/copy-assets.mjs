import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../src/renderer/', import.meta.url);
const target = new URL('../dist/renderer/', import.meta.url);

await mkdir(fileURLToPath(target), { recursive: true });
for (const name of ['index.html', 'styles.css']) {
  await copyFile(fileURLToPath(new URL(name, source)), fileURLToPath(new URL(name, target)));
}
console.log('renderer assets copied');
