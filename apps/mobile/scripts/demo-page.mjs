/**
 * Packs the demo web build (EXPO_PUBLIC_MOCK=1) into one HTML file that works in a sandboxed page:
 *   EXPO_PUBLIC_MOCK=1 npx expo export --platform web --output-dir <build> && node scripts/demo-page.mjs <build> <out.html>
 * Everything is inlined, and the router gets its own location and history because a sandboxed page can't change its address.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const [build, out] = process.argv.slice(2);
if (!build || !out) throw new Error('Usage: node scripts/demo-page.mjs <build dir> <out.html>');

const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.ttf': 'font/ttf' };
const dataUri = (p) => `data:${MIME[extname(p)]};base64,${readFileSync(join(build, p)).toString('base64')}`;
const read = (p) => readFileSync(join(build, p), 'utf8');
const inline = (code) => `<script>${code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>`;

const pack = (code) =>
  code
    .replace(/(["'])\/(assets\/[^"']+\.(?:jpg|png|ttf))\1/g, (_, q, p) => q + dataUri(p) + q)
    .replace(/"paths":\{[^}]*\}/g, '"paths":{}') // every screen is already in the page
    .replace(/\bwindow\.location\b/g, '__loc')
    .replace(/\bwindow\.history\b/g, '__hist');

const SHIM = `
(function () {
  var at = new URL('https://demo.invalid/'), list = [{ url: '/', state: null }], i = 0;
  window.__loc = {
    get href() { return at.href }, get origin() { return at.origin }, get pathname() { return at.pathname },
    get search() { return at.search }, get hash() { return at.hash }, reload: function () { location.reload() }
  };
  var set = function (state, url) { if (url != null) at = new URL(url, at); return { url: at.href, state: state } };
  window.__hist = {
    get state() { return list[i].state }, get length() { return list.length },
    replaceState: function (s, _, u) { list[i] = set(s, u) },
    pushState: function (s, _, u) { list = list.slice(0, i + 1); list.push(set(s, u)); i++ },
    go: function (n) {
      var j = i + (n || 0); if (j < 0 || j >= list.length || j === i) return;
      i = j; at = new URL(list[i].url);
      setTimeout(function () { window.dispatchEvent(new PopStateEvent('popstate', { state: list[i].state })) }, 0);
    },
    back: function () { this.go(-1) }, forward: function () { this.go(1) }
  };
})();`;

const js = '_expo/static/js/web/';
const files = readdirSync(join(build, js)).filter((f) => f.endsWith('.js'));
const pick = (prefix) => files.filter((f) => f.startsWith(prefix));
const first = pick('__expo-metro-runtime');
const common = pick('__common');
const entry = pick('entry-');
if (common.length !== 1 || entry.length !== 1) throw new Error('Unexpected build output');
const screens = files.filter((f) => ![...first, ...common, ...entry].includes(f));

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>MILA demo</title>
<meta name="claude:search" content="Clickable phone app demo of MILA, a dating app. Create an account by answering personal questions, or sign in with any number and code. Swipe profiles ranked by those answers, try a one-minute audio match and a random chat, and message matches. Calls and people are simulated on this page. iPhone style, light and dark.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<style>${read('web.css')}</style>
</head>
<body>
<div id="root"></div>
${inline(read('viewport.js'))}
${inline(SHIM)}
${[...first, ...common, ...screens, ...entry].map((f) => inline(pack(read(js + f)))).join('\n')}
</body>
</html>
`;
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1048576).toFixed(1)} MB`);
