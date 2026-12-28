import fs from 'node:fs';
import path from 'node:path';

const source = path.resolve('tests/snapshots/source-en-120x40.txt');
const destination = path.resolve('docs/assets/tui-source.svg');
const lines = fs.readFileSync(source, 'utf8').trimEnd().split('\n');
const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const width = 1180;
const lineHeight = 20;
const height = lines.length * lineHeight + 32;
const text = lines.map((line, index) => `<text x="16" y="${26 + index * lineHeight}" xml:space="preserve">${escape(line)}</text>`).join('\n');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" rx="12" fill="#0b0f14"/>
<g fill="#e6edf3" font-family="Cascadia Mono, Consolas, monospace" font-size="14">${text}</g>
</svg>\n`;
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, svg);
console.log(`Generated ${destination}`);
