// Explicit opt-in. No browser download or production endpoint is needed at runtime.
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = join(root, 'public', 'vision');
const mirror = process.argv[2];
const models = [
  [
    'pose_landmarker',
    'pose_landmarker_full',
    '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
  ],
  [
    'pose_landmarker',
    'pose_landmarker_lite',
    '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  ],
  [
    'hand_landmarker',
    'hand_landmarker',
    'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  ],
];
const verified = [];
for (const [kind, model, digest] of models) {
  const filename = model + '.task';
  let data;
  if (mirror) {
    data = await readFile(resolve(mirror, filename));
  } else {
    const url =
      'https://storage.googleapis.com/mediapipe-models/' +
      [kind, model, 'float16', '1', filename].join('/');
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(90000) });
    if (!res.ok) throw new Error('Could not retrieve ' + filename + ' (HTTP ' + res.status + ')');
    data = Buffer.from(await res.arrayBuffer());
  }
  if (createHash('sha256').update(data).digest('hex') !== digest) {
    throw new Error('Unexpected model checksum for ' + filename + '. Nothing was installed.');
  }
  verified.push([filename, data]);
}
const wasm = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const assets = (await readdir(wasm)).filter((name) =>
  /^vision_wasm_[a-z_]+\.(js|wasm)$/.test(name),
);
if (!assets.includes('vision_wasm_internal.wasm')) throw new Error('Run npm ci first.');
await mkdir(join(dir, 'wasm'), { recursive: true });
for (const name of assets) await copyFile(join(wasm, name), join(dir, 'wasm', name));
for (const [name, data] of verified) await writeFile(join(dir, name), data);
console.log(
  'Verified three MediaPipe tasks. Restart Vite. Keep public/vision and dist out of the release.',
);
