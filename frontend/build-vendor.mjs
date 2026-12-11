import { copyFileSync, cpSync, mkdirSync } from 'node:fs';

mkdirSync('vendor', { recursive: true });
for (const [pkg, files] of Object.entries({
  katex: ['katex.min.js', 'katex.min.css', 'contrib/auto-render.min.js'],
  sweetalert2: ['sweetalert2.min.css', 'sweetalert2.min.js'],
  tailwindcss: []
})) {
  const source = `node_modules/${pkg}`;
  copyFileSync(`${source}/LICENSE`, `vendor/LICENSE-${pkg}.txt`);
  for (const file of files) {
    copyFileSync(`${source}/dist/${file}`, `vendor/${file.split('/').at(-1)}`);
  }
}
cpSync('node_modules/katex/dist/fonts', 'vendor/fonts', { recursive: true });
