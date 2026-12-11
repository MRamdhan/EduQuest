import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

globalThis.window = {};
const { resolveApiBase } = await import('../js/config/constants.js');
const file = path => new URL('../' + path, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');

test('mobile LAN and desktop development target the host serving the page', () => {
  for (const host of ['192.168.1.2', 'localhost', '127.0.0.1', '[::1]']) {
    for (const port of [5173, 5500, 8080]) {
      assert.equal(resolveApiBase(new URL(`http://${host}:${port}/`)), `http://${host}:8000/api`);
    }
  }
});

test('same-origin deployment and explicit API overrides remain available', () => {
  const page = new URL('https://eduquest.example:8080/');
  assert.equal(resolveApiBase(page), '/api');
  assert.equal(resolveApiBase(new URL('http://dev.test:8000/')), '/api');
  assert.equal(resolveApiBase(page, 'https://api.example/api/'), 'https://api.example/api');
});

test('HTML loads only local scripts with compiled responsive Tailwind styles', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /text\/tailwindcss|cdn\.jsdelivr|cdn\.tailwindcss/);
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(scripts.includes('js/main.js') && scripts.includes('vendor/sweetalert2.min.js'));
  for (const path of scripts) {
    assert.match(path, /^(js|vendor)\//);
    assert.ok(existsSync(file(path)), path);
  }
  const css = read('vendor/eduquest.min.css');
  for (const selector of ['.btn-primary', '.material-content', '.bg-brand-700', '@media (min-width:768px)']) {
    assert.ok(css.includes(selector), selector);
  }
});

test('bundled formulas, auto-render, fonts and notifications are available', () => {
  const sandbox = {};
  for (const asset of ['katex.min.js', 'auto-render.min.js', 'sweetalert2.min.js']) {
    runInNewContext(read('vendor/' + asset), sandbox);
  }
  assert.equal(sandbox.katex.version, JSON.parse(read('package.json')).devDependencies.katex);
  assert.match(sandbox.katex.renderToString('x^2 + y^2'), /katex-mathml/);
  assert.equal(typeof sandbox.renderMathInElement, 'function');
  assert.equal(typeof sandbox.Swal.fire, 'function');
  const fonts = [...read('vendor/katex.min.css').matchAll(/url\(["']?(fonts\/[^)"']+)/g)];
  assert.ok(fonts.length > 0);
  for (const [, path] of fonts) assert.ok(existsSync(file('vendor/' + path)), path);
});
