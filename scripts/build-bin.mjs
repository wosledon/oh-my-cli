import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const platformMap = { win32: 'win', win: 'win', darwin: 'macos', macos: 'macos', linux: 'linux' };
const archMap = { x64: 'x64', arm64: 'arm64' };
const args = process.argv.slice(2);
const platform = platformMap[args[0] ?? process.platform];
const arch = archMap[args[1] ?? process.arch];

if (!platform || !arch) {
  throw new Error(`Unsupported platform: ${process.platform}/${process.arch}`);
}

const input = path.join(root, 'dist-bundle', 'cli.js');
const outputDir = path.join(root, 'dist-bin');
const output = path.join(outputDir, `omc-${platform}-${arch}${platform === 'win' ? '.exe' : ''}`);
const pkgBin = path.join(root, 'node_modules', '@yao-pkg', 'pkg', 'lib-es5', 'bin.js');

mkdirSync(outputDir, { recursive: true });

const result = spawnSync(process.execPath, [pkgBin, input, '--target', `node22-${platform}-${arch}`, '--output', output, '--config', path.join(root, 'pkg.config.mjs')], {
  cwd: root,
  stdio: 'inherit',
});

if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Built ${output}`);
