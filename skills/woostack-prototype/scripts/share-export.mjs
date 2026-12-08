#!/usr/bin/env node
// Share export: inline a static prototype folder (a review page or any static build output) into one
// self-contained HTML file that opens from an email attachment with no network. No dependencies.
//
//   node share-export.mjs <prototype-folder> --name <name> [--out <dir>] [--entry index.html]
//     [--include <folder-or-glob> ...]
//     [--snapshot <label>] [--json]
//
// Writes <out>/<name>-prototype.html (default out: the folder's parent) and reports its size, the
// largest assets, what was left out, and whether it is over the 10 MB email target.
// Exit codes: 0 written, 1 export blocked (nothing written), 2 invalid invocation.

import { createHash } from "node:crypto";
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const SIZE_LIMIT = 10 * 1024 * 1024;

const MIME = {
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".css": "text/css",
  ".csv": "text/csv",
  ".gif": "image/gif",
  ".htm": "text/html",
  ".html": "text/html",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".json": "application/json",
  ".m4a": "audio/mp4",
  ".mjs": "text/javascript",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".oga": "audio/ogg",
  ".ogg": "audio/ogg",
  ".otf": "font/otf",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".txt": "text/plain",
  ".vtt": "text/vtt",
  ".wasm": "application/wasm",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
};
const TEXT_TYPES = new Set([
  ".css",
  ".csv",
  ".js",
  ".json",
  ".mjs",
  ".svg",
  ".txt",
  ".vtt",
  ".xml",
]);
const PAGE_EXT = new Set([".html", ".htm"]);
// Review-only tooling that never belongs in a share file, besides anything marked data-proto-review-only.
const REVIEW_TOOL = /(?:^|[/\\])axe(?:-core)?(?:\.min)?\.js$/i;
// Attributes whose remote value would make the page fetch from the network.
const FETCHING_ATTRS = new Set(["src", "poster", "data", "srcset", "imagesrcset", "background"]);
const HINT_RELS =
  /\b(?:preconnect|dns-prefetch|preload|modulepreload|prefetch|prerender|manifest)\b/i;

const TAG =
  /<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/y;
const ATTR = /(\s+)([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
// A quoted string that is entirely a relative or root-relative file path, in scripts or JSON.
const PATH_LITERAL =
  /(["'`])((?:\.{1,2}\/|\/)?[\w@~%+-][\w@~%+.-]*(?:\/[\w@~%+.-]+)*\.[A-Za-z0-9]{1,12})([?#][^"'`\s]*)?\1/g;
const PAGE_TOKEN = /[\w@~%+./-]*[\w-]\.html?(?![\w-])/g;
const REMOTE_LITERAL = /["'`]((?:https?:)?\/\/[^"'`\s]+)["'`]/g;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/g;
const CSS_IMPORT = /@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^)"'\s;]+))\s*\)?([^;]*);/g;

// Without scripts, as in some phone previews, the note is the only thing shown, centered so a
// preview's toolbar can't cover it. With scripts it moves to the top and gains its Got it button.
const HOW_TO_OPEN = `<div id="share-how-to-open" role="note" aria-label="How to open" style="position:fixed;z-index:2147483647;top:50%;left:16px;right:16px;transform:translateY(-50%);max-width:560px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:14px 16px;border-radius:12px;background:#f2f2f3;color:#151618;border:1px solid #c9cacd;box-shadow:0 4px 16px rgb(0 0 0 / 0.25);font:15px/1.45 system-ui,-apple-system,sans-serif"><p style="margin:0;flex:1 1 280px;color:inherit;font-size:inherit"><strong>How to open:</strong> download this attachment, then open it in a web browser such as Chrome, Safari, Edge or Firefox. It is one file and works without the internet. If a phone shows only this note, or its buttons don't respond, open the file on a computer.</p><button type="button" hidden onclick="this.parentElement.remove()" style="font:inherit;font-weight:600;padding:6px 14px;border:0;border-radius:7px;background:#151618;color:#f2f2f3;cursor:pointer">Got it</button></div><script>(() => { const note = document.getElementById("share-how-to-open"); Object.assign(note.style, { top: "0", left: "0", right: "0", transform: "none", maxWidth: "none", borderRadius: "0", border: "0", borderBottom: "1px solid #c9cacd", padding: "10px 16px", fontSize: "14px" }); note.querySelector("button").hidden = false; })();</script>`;

// Runs first in the share file: pages the prototype frames or opens (such as app.html) live in the
// share-pages data. Frames get them through srcdoc, links and window.open through blob URLs.
const PAGE_SHIM = `(() => {
  const data = document.getElementById("share-pages");
  const pages = JSON.parse(data.textContent);
  data.remove();
  const dir = location.href.replace(/[?#].*$/, "").replace(/[^/]*$/, "");
  const find = (value) => {
    if (typeof value !== "string" && !(value instanceof URL)) return null;
    let url;
    try { url = new URL(value, location.href); } catch { return null; }
    const plain = url.href.replace(/[?#].*$/, "");
    const keys = [plain.startsWith(dir) ? plain.slice(dir.length) : "", url.pathname.slice(1)];
    for (const key of keys) {
      let name = key;
      try { name = decodeURIComponent(key); } catch { /* Keep the raw key. */ }
      if (Object.hasOwn(pages, name)) return pages[name];
    }
    return null;
  };
  const blob = (page) => URL.createObjectURL(new Blob([page], { type: "text/html" }));
  const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "src");
  Object.defineProperty(HTMLIFrameElement.prototype, "src", {
    ...src,
    set(value) {
      const page = find(value);
      if (page === null) src.set.call(this, value);
      else this.srcdoc = page;
    },
  });
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (this instanceof HTMLIFrameElement && String(name).toLowerCase() === "src") {
      const page = find(String(value));
      if (page !== null) { this.srcdoc = page; return; }
    }
    setAttribute.call(this, name, value);
  };
  const open = window.open;
  window.open = function (url, target, features) {
    const page = find(url);
    return open.call(window, page === null ? url : blob(page), target, features);
  };
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || event.defaultPrevented) return;
    const page = find(link.getAttribute("href"));
    if (page === null) return;
    event.preventDefault();
    open.call(window, blob(page), link.target || "_self");
  });
  const start = () => {
    for (const frame of document.querySelectorAll("iframe[data-share-src]")) frame.src = frame.dataset.shareSrc;
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();`;

// Runs first in every page when --include named folders: files the prototype finds by building
// paths at run time live in the share-assets data, and these patches swap such a path for its data
// URI in image sources, HTML strings, inline styles set from scripts, and fetch.
const ASSET_SHIM = `(() => {
  let assets = null;
  for (let w = window; ; w = w.parent) {
    try { if (w.__shareAssets) { assets = w.__shareAssets; break; } } catch { break; }
    if (w === w.parent) break;
  }
  try { assets = assets || (window.opener && window.opener.__shareAssets); } catch { /* No opener. */ }
  if (!assets) return;
  window.__shareAssets = assets;
  const cache = new Map();
  const keyOf = (value) => {
    if (typeof value !== "string") return null;
    const text = value.trim();
    if (!text || /^(?:[a-z][a-z0-9+.-]*:|\\/\\/|#)/i.test(text)) return null;
    let key;
    try { key = decodeURIComponent(new URL(text, SHARE_BASE).pathname.slice(1)); } catch { return null; }
    return Object.hasOwn(assets, key) ? key : null;
  };
  const uri = (value) => {
    const key = keyOf(value);
    if (key === null) return null;
    if (!cache.has(key)) {
      const a = assets[key];
      cache.set(key, a.b !== undefined ? "data:" + a.m + ";base64," + a.b : "data:" + a.m + ";charset=utf-8," + encodeURIComponent(a.t));
    }
    return cache.get(key);
  };
  const swap = (value) => uri(value) ?? value;
  const swapSrcset = (value) => /data:/.test(value) ? value : String(value).split(",").map((part) => {
    const [url, ...rest] = part.trim().split(/\\s+/);
    return [swap(url), ...rest].join(" ");
  }).join(", ");
  const swapCss = (value) => String(value).replace(/url\\(\\s*(["']?)([^"')]+)\\1\\s*\\)/g, (whole, quote, url) => {
    const data = uri(url);
    return data ? 'url("' + data + '")' : whole;
  });
  const swapHtml = (html) => String(html)
    .replace(/(\\s(?:src|poster|href|data-src)\\s*=\\s*)(["'])([^"']*)\\2/gi, (whole, name, quote, value) => {
      const data = uri(value);
      return data ? name + quote + data + quote : whole;
    })
    .replace(/(\\ssrcset\\s*=\\s*)(["'])([^"']*)\\2/gi, (whole, name, quote, value) => name + quote + swapSrcset(value) + quote)
    .replace(/url\\(\\s*(&quot;|["']?)([^"')&]+)\\1\\s*\\)/g, (whole, quote, url) => {
      const data = uri(url);
      return data ? "url(" + quote + data + quote + ")" : whole;
    });
  const patch = (proto, prop, change) => {
    const desc = proto && Object.getOwnPropertyDescriptor(proto, prop);
    if (!desc || !desc.set) return;
    Object.defineProperty(proto, prop, { ...desc, set(value) { desc.set.call(this, change(value)); } });
  };
  for (const proto of [HTMLImageElement.prototype, HTMLSourceElement.prototype]) {
    patch(proto, "src", swap);
    patch(proto, "srcset", swapSrcset);
  }
  patch(HTMLMediaElement.prototype, "src", swap);
  patch(HTMLVideoElement.prototype, "poster", swap);
  patch(Element.prototype, "innerHTML", swapHtml);
  patch(Element.prototype, "outerHTML", swapHtml);
  const insertAdjacentHTML = Element.prototype.insertAdjacentHTML;
  Element.prototype.insertAdjacentHTML = function (where, html) { return insertAdjacentHTML.call(this, where, swapHtml(html)); };
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    const lower = String(name).toLowerCase();
    if (lower === "srcset") value = swapSrcset(value);
    else if (lower === "style") value = swapCss(value);
    else if (lower === "src" || lower === "poster" || (lower === "href" && !(this instanceof HTMLAnchorElement))) value = swap(String(value));
    return setAttribute.call(this, name, value);
  };
  const style = CSSStyleDeclaration.prototype;
  for (const prop of ["background", "backgroundImage", "cssText"]) {
    for (let proto = Object.getPrototypeOf(document.documentElement.style); proto; proto = Object.getPrototypeOf(proto)) {
      if (Object.getOwnPropertyDescriptor(proto, prop)) { patch(proto, prop, swapCss); break; }
    }
  }
  const setProperty = style.setProperty;
  style.setProperty = function (name, value, priority) { return setProperty.call(this, name, value == null ? value : swapCss(value), priority); };
  const fetchOriginal = window.fetch;
  if (fetchOriginal) {
    window.fetch = function (input, init) {
      const key = keyOf(typeof input === "string" ? input : input instanceof URL ? input.href : null);
      if (key === null) return fetchOriginal.call(this, input, init);
      const a = assets[key];
      const body = a.b !== undefined ? Uint8Array.from(atob(a.b), (c) => c.charCodeAt(0)) : a.t;
      return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": a.m } }));
    };
  }
  const fix = (el) => {
    if (!(el instanceof Element)) return;
    for (const name of ["src", "poster"]) {
      const value = el.getAttribute(name);
      if (value && uri(value)) setAttribute.call(el, name, uri(value));
    }
    const srcset = el.getAttribute("srcset");
    if (srcset && swapSrcset(srcset) !== srcset) setAttribute.call(el, "srcset", swapSrcset(srcset));
    // Some engines expose no style property setters to patch; catch url() in the style attribute.
    const css = el.getAttribute("style");
    if (css && css.includes("url(") && swapCss(css) !== css) setAttribute.call(el, "style", swapCss(css));
  };
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") fix(record.target);
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        fix(node);
        for (const el of node.querySelectorAll("[src], [srcset], [poster], [style]")) fix(el);
      }
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "srcset", "poster", "style"] });
})();`;

export class ShareExportError extends Error {
  constructor(problems) {
    super(`Share export blocked:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
    this.problems = problems;
  }
}

const slug = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const escapeScript = (text) => text.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const escapeStyle = (text) => text.replace(/<\/(style)/gi, "<\\/$1");
const escapeAttr = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const decodeAttr = (text) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

function parseAttrs(text) {
  const attrs = [];
  for (const match of text.matchAll(ATTR)) {
    const value = match[3] ?? match[4] ?? match[5];
    attrs.push({
      name: match[2],
      lower: match[2].toLowerCase(),
      raw: match[0],
      value: value === undefined ? undefined : decodeAttr(value),
    });
  }
  return attrs;
}

function renderTag(name, attrs, selfClose) {
  const body = attrs
    .map((attr) =>
      attr.changed
        ? attr.value === undefined
          ? ` ${attr.name}`
          : ` ${attr.name}="${escapeAttr(attr.value)}"`
        : attr.raw,
    )
    .join("");
  return `<${name}${body}${selfClose ? " /" : ""}>`;
}

const attrValue = (attrs, name) => attrs.find((attr) => attr.lower === name)?.value;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function groupByFolder(items) {
  const groups = new Map();
  for (const item of items) {
    const folder = path.posix.dirname(item.path);
    const group = groups.get(folder) ?? { folder, files: 0, bytes: 0 };
    group.files += 1;
    group.bytes += item.bytes;
    groups.set(folder, group);
  }
  return [...groups.values()].sort((a, b) => b.bytes - a.bytes);
}

export function exportPrototype({
  source,
  name,
  out,
  entry = "index.html",
  snapshot,
  include = [],
  now = new Date(),
}) {
  if (!source) throw new TypeError("source folder is required");
  if (!name || !slug(name)) throw new TypeError("name is required");
  const root = realpathSync(path.resolve(source));
  if (!statSync(root).isDirectory()) throw new TypeError(`${source} is not a folder`);
  const entryFile = path.join(root, entry);
  if (!existsSync(entryFile)) throw new ShareExportError([`no ${entry} in ${root}`]);
  const outDir = path.resolve(out ?? path.dirname(root));
  const outFile = path.join(outDir, `${slug(name)}-prototype.html`);

  const problems = [];
  const warnings = [];
  const removed = [];
  const assets = new Map(); // rel -> { bytes, uses }
  const included = new Map(); // absolute file -> Buffer, for the snapshot hash
  const uris = new Map();
  const texts = new Map();
  const corpus = []; // script and page text, to spot folder names used to build paths
  const active = new Set();
  const pages = new Map(); // key -> absolute file
  const leftOut = new Set(); // review-only and loading-hint files, reported as removed
  const rel = (file) => path.relative(root, file).split(path.sep).join("/");
  const network = (label, url) =>
    problems.push(
      `${label} loads ${url} from the network; save it into the prototype folder first`,
    );

  const read = (file) => {
    if (!included.has(file)) included.set(file, readFileSync(file));
    return included.get(file);
  };
  const use = (file, bytes) => {
    const key = rel(file);
    const asset = assets.get(key) ?? { path: key, bytes: 0, uses: 0 };
    asset.bytes += bytes;
    asset.uses += 1;
    assets.set(key, asset);
  };

  // Resolve a reference from a file in dir: { skip }, { remote }, { missing }, or { file }.
  function resolve(ref, dir) {
    const value = ref.trim();
    if (!value || /^(?:#|data:|blob:|mailto:|tel:|javascript:|about:)/i.test(value))
      return { skip: true };
    if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(value)) return { remote: value };
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return { skip: true };
    const bare = value.replace(/[?#].*$/, "");
    if (!bare) return { skip: true };
    let decoded = bare;
    try {
      decoded = decodeURIComponent(bare);
    } catch {
      /* Keep the raw path. */
    }
    const candidate = decoded.startsWith("/")
      ? path.join(root, decoded)
      : path.resolve(dir, decoded);
    if (!existsSync(candidate) || !statSync(candidate).isFile()) return { missing: value };
    const real = realpathSync(candidate);
    if (real !== root && !real.startsWith(root + path.sep)) return { outside: value };
    return { file: real, hash: value.includes("#") ? value.slice(value.indexOf("#")) : "" };
  }

  function addPage(file) {
    if (file === entryFile) return;
    pages.set(rel(file), file);
  }

  function findPages(text, dir) {
    for (const [token] of text.matchAll(PAGE_TOKEN)) {
      const found = resolve(token, dir);
      if (found.file) addPage(found.file);
    }
  }

  // ctx carries the loading page's folder and whether scripts run as modules, for script paths.
  function dataUri(file, from, ctx = { pageDir: path.dirname(from), module: false }) {
    const ext = path.extname(file).toLowerCase();
    const isJs = ext === ".js" || ext === ".mjs";
    const key = isJs ? `${file}\0${ctx.pageDir}\0${ctx.module}` : file;
    if (uris.has(key)) {
      const uri = uris.get(key);
      use(file, assetBytes(file));
      return uri;
    }
    if (active.has(file)) {
      problems.push(
        `${rel(file)} and ${rel(from)} include each other; build the prototype into one bundle first`,
      );
      return "";
    }
    active.add(file);
    const mime = MIME[ext] ?? "application/octet-stream";
    let uri;
    if (ext === ".css")
      uri = `data:text/css;charset=utf-8,${encodeURIComponent(processCss(read(file).toString("utf8"), file))}`;
    else if (ext === ".js" || ext === ".mjs")
      uri = `data:text/javascript;charset=utf-8,${encodeURIComponent(processJs(file, ctx))}`;
    else if (TEXT_TYPES.has(ext))
      uri = `data:${mime};charset=utf-8,${encodeURIComponent(read(file).toString("utf8"))}`;
    else uri = `data:${mime};base64,${read(file).toString("base64")}`;
    active.delete(file);
    uris.set(key, uri);
    use(file, assetBytes(file));
    return uri;
  }

  // Approximate bytes a file adds per use: its text, or its base64 size for binary files.
  function assetBytes(file) {
    const size = read(file).length;
    return TEXT_TYPES.has(path.extname(file).toLowerCase()) ? size : Math.ceil(size / 3) * 4;
  }

  // Classic scripts resolve paths from the page, falling back to the script's folder; module
  // specifiers and new URL(x, import.meta.url) resolve from the script, falling back to the page.
  function processJsText(text, file, ctx = { pageDir: path.dirname(file), module: false }) {
    const dir = path.dirname(file);
    const dirs = ctx.module ? [dir, ctx.pageDir] : [ctx.pageDir, dir];
    corpus.push(text);
    findPages(text, ctx.pageDir);
    for (const [, url] of text.matchAll(REMOTE_LITERAL)) {
      if (!/^\/\/\s/.test(url))
        warnings.push(
          `${rel(file)} mentions ${url}; confirm it is only a link, since nothing is fetched`,
        );
    }
    return text.replace(PATH_LITERAL, (whole, quote, ref, suffix = "") => {
      const found = dirs.map((from) => resolve(ref, from)).find((item) => item.file) ?? {};
      if (!found.file || found.file === file) return whole;
      if (PAGE_EXT.has(path.extname(found.file).toLowerCase())) return whole;
      if (REVIEW_TOOL.test(found.file)) return whole;
      const hash = suffix.startsWith("#") ? suffix : "";
      return `${quote}${dataUri(found.file, file, ctx)}${hash}${quote}`;
    });
  }

  function processJs(file, ctx) {
    const key = `${file}\0${ctx.pageDir}\0${ctx.module}`;
    if (!texts.has(key)) texts.set(key, processJsText(read(file).toString("utf8"), file, ctx));
    return texts.get(key);
  }

  function processCss(text, file, seen = new Set([file])) {
    const dir = path.dirname(file);
    const label = rel(file);
    const imported = text.replace(CSS_IMPORT, (whole, a, b, c, media) => {
      const found = resolve(a ?? b ?? c ?? "", dir);
      if (found.remote) {
        network(label, found.remote);
        return whole;
      }
      if (!found.file) {
        if (found.missing || found.outside)
          warnings.push(`${label} imports missing ${found.missing ?? found.outside}`);
        return whole;
      }
      if (seen.has(found.file)) {
        problems.push(`${label} and ${rel(found.file)} import each other`);
        return "";
      }
      const css = processCss(
        read(found.file).toString("utf8"),
        found.file,
        new Set([...seen, found.file]),
      );
      use(found.file, read(found.file).length);
      return media.trim() ? `@media ${media.trim()} {\n${css}\n}` : css;
    });
    return processCssUrls(imported, dir, label);
  }

  function processCssUrls(text, dir, label) {
    return text.replace(CSS_URL, (whole, a, b, c) => {
      const found = resolve(a ?? b ?? c ?? "", dir);
      if (found.remote) {
        network(label, found.remote);
        return whole;
      }
      if (found.missing || found.outside) {
        warnings.push(`${label} refers to missing ${found.missing ?? found.outside}`);
        return whole;
      }
      if (!found.file) return whole;
      return `url("${dataUri(found.file, path.join(dir, "x"))}${found.hash}")`;
    });
  }

  function processSrcset(value, dir, label) {
    if (/\bdata:/i.test(value)) return value;
    return value
      .split(",")
      .map((candidate) => {
        const [ref, ...descriptor] = candidate.trim().split(/\s+/);
        const found = resolve(ref ?? "", dir);
        if (found.remote) network(label, found.remote);
        if (!found.file) return candidate.trim();
        return [dataUri(found.file, path.join(dir, "x")), ...descriptor].join(" ");
      })
      .join(", ");
  }

  function processHtml(html, file, isEntry) {
    const dir = path.dirname(file);
    const label = rel(file);
    corpus.push(html);
    let output = "";
    let index = 0;
    let sawHead = false;
    let sawBody = false;

    const reviewOnly = (attrs, ref) =>
      attrs.some((attr) => attr.lower === "data-proto-review-only") ||
      (ref && REVIEW_TOOL.test(ref.replace(/[?#].*$/, "")));

    function script(attrs, content) {
      const src = attrValue(attrs, "src");
      if (reviewOnly(attrs, src)) {
        const found = src ? resolve(src, dir) : {};
        if (found.file) leftOut.add(found.file);
        removed.push({
          path: found.file ? rel(found.file) : (src ?? `inline script in ${label}`),
          reason: "review-only tooling",
        });
        return "";
      }
      const isModule = (attrValue(attrs, "type") ?? "").toLowerCase() === "module";
      const ctx = { pageDir: dir, module: isModule };
      if (src === undefined)
        return `${renderTag("script", attrs)}${escapeScript(processJsText(content, file, ctx))}</script>`;
      const found = resolve(src, dir);
      if (found.remote) {
        network(label, found.remote);
        return `${renderTag("script", attrs)}${content}</script>`;
      }
      if (!found.file) {
        if (found.missing || found.outside)
          warnings.push(`${label} loads missing script ${found.missing ?? found.outside}`);
        return `${renderTag("script", attrs)}${content}</script>`;
      }
      const kept = attrs.filter(
        (attr) => !["src", "integrity", "crossorigin", "async"].includes(attr.lower),
      );
      if (!isModule && attrs.some((attr) => attr.lower === "defer")) {
        // Keep deferred classic scripts deferred: an inline script would run before the page is parsed.
        return `${renderTag("script", [...kept, { name: "src", value: dataUri(found.file, file, ctx), changed: true }])}</script>`;
      }
      const code = processJs(found.file, ctx);
      use(found.file, read(found.file).length);
      return `${renderTag(
        "script",
        kept.filter((attr) => attr.lower !== "defer"),
      )}${escapeScript(code)}</script>`;
    }

    function link(attrs, raw) {
      const href = attrValue(attrs, "href");
      const relValue = (attrValue(attrs, "rel") ?? "").toLowerCase();
      if (href === undefined) return raw;
      const found = resolve(href, dir);
      if (reviewOnly(attrs, href)) {
        if (found.file) leftOut.add(found.file);
        removed.push({ path: found.file ? rel(found.file) : href, reason: "review-only tooling" });
        return "";
      }
      if (/\bstylesheet\b/.test(relValue)) {
        if (found.remote) {
          network(label, found.remote);
          return raw;
        }
        if (!found.file) {
          if (found.missing || found.outside)
            warnings.push(`${label} loads missing stylesheet ${found.missing ?? found.outside}`);
          return raw;
        }
        const media = attrValue(attrs, "media");
        const css = processCss(read(found.file).toString("utf8"), found.file);
        use(found.file, read(found.file).length);
        return `<style${media ? ` media="${escapeAttr(media)}"` : ""}>${escapeStyle(css)}</style>`;
      }
      if (HINT_RELS.test(relValue)) {
        if (found.file) leftOut.add(found.file);
        removed.push({
          path: found.file ? rel(found.file) : href,
          reason: `${relValue} link, not needed in one file`,
          hint: found.file,
        });
        return "";
      }
      if (found.remote) {
        removed.push({ path: href, reason: "would load from the network" });
        return "";
      }
      if (!found.file) return raw;
      return renderTag(
        "link",
        attrs.map((attr) =>
          attr.lower === "href"
            ? { ...attr, value: dataUri(found.file, file), changed: true }
            : attr,
        ),
      );
    }

    function element(name, attrs, selfClose, raw) {
      const tag = name.toLowerCase();
      if (tag === "meta" || tag === "base") return raw;
      let changed = false;
      const next = attrs.map((attr) => {
        if (attr.value === undefined || attr.lower.startsWith("on")) return attr;
        if (attr.lower === "style") {
          const css = processCssUrls(attr.value, dir, label);
          if (css === attr.value) return attr;
          changed = true;
          return { ...attr, value: css, changed: true };
        }
        if (attr.lower === "srcset" || attr.lower === "imagesrcset") {
          const value = processSrcset(attr.value, dir, label);
          if (value === attr.value) return attr;
          changed = true;
          return { ...attr, value, changed: true };
        }
        const found = resolve(attr.value, dir);
        if (found.remote && FETCHING_ATTRS.has(attr.lower) && tag !== "a") {
          network(label, found.remote);
          return attr;
        }
        if (!found.file) return attr;
        if (PAGE_EXT.has(path.extname(found.file).toLowerCase())) {
          addPage(found.file);
          if ((tag === "iframe" || tag === "frame") && attr.lower === "src") {
            changed = true;
            return { ...attr, name: "data-share-src", changed: true };
          }
          return attr;
        }
        changed = true;
        return { ...attr, value: dataUri(found.file, file) + found.hash, changed: true };
      });
      let result = changed ? renderTag(name, next, selfClose) : raw;
      if (tag === "head" && !sawHead) {
        sawHead = true;
        result += "\u0000SHARE_HEAD\u0000";
      }
      if (isEntry && tag === "body" && !sawBody) {
        sawBody = true;
        result += HOW_TO_OPEN;
      }
      return result;
    }

    while (index < html.length) {
      const lt = html.indexOf("<", index);
      if (lt === -1) {
        output += html.slice(index);
        break;
      }
      output += html.slice(index, lt);
      if (html.startsWith("<!--", lt)) {
        const end = html.indexOf("-->", lt + 4);
        const stop = end === -1 ? html.length : end + 3;
        output += html.slice(lt, stop);
        index = stop;
        continue;
      }
      TAG.lastIndex = lt;
      const match = TAG.exec(html);
      if (!match) {
        output += "<";
        index = lt + 1;
        continue;
      }
      const [raw, name, attrText, slash] = match;
      const attrs = parseAttrs(attrText);
      const tag = name.toLowerCase();
      index = lt + raw.length;
      if (tag === "script" || tag === "style") {
        const close = html.toLowerCase().indexOf(`</${tag}`, index);
        const end = close === -1 ? html.length : close;
        const content = html.slice(index, end);
        const after = close === -1 ? html.length : html.indexOf(">", close) + 1;
        index = after;
        output +=
          tag === "script"
            ? script(attrs, content)
            : `${raw}${escapeStyle(processCss(content, file))}</style>`;
        continue;
      }
      output += tag === "link" ? link(attrs, raw) : element(name, attrs, Boolean(slash), raw);
    }

    if (!sawHead)
      output = output.replace(
        /^(\s*<!doctype[^>]*>)?/i,
        (doctype) => `${doctype}\u0000SHARE_HEAD\u0000`,
      );
    if (isEntry && !sawBody) output += HOW_TO_OPEN;
    return output;
  }

  const entryHtml = read(entryFile).toString("utf8");
  let html = processHtml(entryHtml, entryFile, true);
  const pageHtml = {};
  const done = new Set();
  for (
    let pending = [...pages];
    pending.length;
    pending = [...pages].filter(([key]) => !done.has(key))
  ) {
    for (const [key, file] of pending) {
      done.add(key);
      pageHtml[key] = processHtml(read(file).toString("utf8"), file, false);
      use(file, read(file).length);
    }
  }
  // Files under --include folders or globs go into a path-to-data map that ASSET_SHIM resolves.
  const patterns = [include]
    .flat()
    .filter(Boolean)
    .map((pattern) => {
      const clean = String(pattern).replace(/^\.\//, "").replace(/\\/g, "/");
      const full = path.join(root, clean);
      if (!/[*?]/.test(clean) && existsSync(full) && statSync(full).isDirectory())
        return { pattern, test: (relPath) => relPath.startsWith(`${clean.replace(/\/+$/, "")}/`) };
      const source = clean
        .replace(/\/+$/, "/**")
        .split("**")
        .map((part) =>
          part
            .replace(/[.+^${}()|[\]\\]/g, "\\$&")
            .replace(/\*/g, "[^/]*")
            .replace(/\?/g, "[^/]"),
        )
        .join(".*");
      const regex = new RegExp(`^${source}$`);
      return { pattern, test: (relPath) => regex.test(relPath) };
    });
  const shareAssets = {};
  if (patterns.length) {
    const files = walk(root).map((file) => realpathSync(file));
    for (const { pattern, test } of patterns) {
      const matched = files.filter(
        (file) => test(rel(file)) && file !== entryFile && file !== outFile,
      );
      if (!matched.length) warnings.push(`--include ${pattern} matched no files`);
      for (const file of matched) {
        const key = rel(file);
        if (shareAssets[key]) continue;
        const ext = path.extname(file).toLowerCase();
        const mime = MIME[ext] ?? "application/octet-stream";
        shareAssets[key] = TEXT_TYPES.has(ext)
          ? { m: mime, t: read(file).toString("utf8") }
          : { m: mime, b: read(file).toString("base64") };
        use(file, assetBytes(file));
      }
    }
  }
  const hasAssets = Object.keys(shareAssets).length > 0;
  // Each page resolves built paths from its own folder, as a browser would.
  const assetShim = (pageKey) => {
    if (!hasAssets) return "";
    const folder = path.posix.dirname(pageKey);
    const base = `https://share.invalid/${folder === "." ? "" : `${encodeURI(folder)}/`}`;
    return `<script>${ASSET_SHIM.replace("SHARE_BASE", JSON.stringify(base))}</script>`;
  };
  for (const key of Object.keys(pageHtml))
    pageHtml[key] = pageHtml[key].replace("\u0000SHARE_HEAD\u0000", assetShim(key));
  if (problems.length) throw new ShareExportError([...new Set(problems)]);

  const hash = createHash("sha256");
  for (const file of [...included.keys()].sort())
    hash
      .update(`${rel(file)}\0`)
      .update(included.get(file))
      .update("\0");
  const digest = hash.digest("hex").slice(0, 12);
  const snapshotLabel = snapshot ?? path.basename(root);
  const stamp = now.toISOString().replace(/\.\d+Z$/, "Z");
  let head = `<meta name="prototype-snapshot" content="${escapeAttr(`${snapshotLabel}; sha256 ${digest}; exported ${stamp}`)}">`;
  if (Object.keys(pageHtml).length) {
    const json = JSON.stringify(pageHtml).replace(/</g, "\\u003c");
    head += `<script type="application/json" id="share-pages">${json}</script><script>${PAGE_SHIM}</script>`;
  }
  if (hasAssets) {
    const json = JSON.stringify(shareAssets).replace(/</g, "\\u003c");
    head += `<script type="application/json" id="share-assets">${json}</script><script>window.__shareAssets = JSON.parse(document.getElementById("share-assets").textContent);</script>${assetShim(rel(entryFile))}`;
  }
  html = html.replace("\u0000SHARE_HEAD\u0000", head);

  writeFileSync(outFile, html);
  const bytes = Buffer.byteLength(html);
  const usedFiles = new Set(included.keys());
  const unused = walk(root)
    .map((file) => realpathSync(file))
    .filter((file) => !usedFiles.has(file) && !leftOut.has(file) && file !== outFile)
    .map((file) => ({ path: rel(file), bytes: statSync(file).size }))
    .sort((a, b) => b.bytes - a.bytes);
  const text = corpus.join("\n");
  const unusedFolders = groupByFolder(unused).map((group) => ({
    ...group,
    // A folder named in a path that a script builds, such as `symbols/${name}` or "img/" + name.
    suggestInclude:
      group.folder !== "." &&
      group.folder
        .split("/")
        .some((segment) =>
          new RegExp(
            `(?:^|[^\\w.-])${segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(?:\\$\\{|["'\`]\\s*\\+)`,
          ).test(text),
        ),
  }));
  return {
    file: outFile,
    bytes,
    overLimit: bytes > SIZE_LIMIT,
    snapshot: { label: snapshotLabel, sha256: digest, exported: stamp },
    pages: Object.keys(pageHtml),
    assets: [...assets.values()]
      .filter((asset) => asset.path !== rel(entryFile))
      .sort((a, b) => b.bytes - a.bytes),
    // A loading hint for a file that is included anyway is not worth reporting.
    removed: removed
      .filter((item) => !usedFiles.has(item.hint))
      .map(({ path: where, reason }) => ({ path: where, reason })),
    unused,
    unusedFolders,
    included: {
      files: Object.keys(shareAssets).length,
      folders: groupByFolder(
        Object.keys(shareAssets).map((key) => ({
          path: key,
          bytes: read(path.join(root, key)).length,
        })),
      ),
    },
    assetFolders: groupByFolder(assets.values()),
    warnings: [...new Set(warnings)],
  };
}

export function formatReport(report) {
  const lines = [`Wrote ${report.file} (${formatBytes(report.bytes)})`];
  lines.push(
    `Snapshot: ${report.snapshot.label}, sha256 ${report.snapshot.sha256}, exported ${report.snapshot.exported}`,
  );
  if (report.pages.length) lines.push(`Pages inside: ${report.pages.join(", ")}`);
  if (report.assets.length) {
    lines.push("Largest assets (approximate bytes each adds):");
    for (const asset of report.assets.slice(0, 8)) {
      lines.push(
        `  ${formatBytes(asset.bytes).padStart(10)}  ${asset.path}${asset.uses > 1 ? ` (used ${asset.uses} times)` : ""}`,
      );
    }
  }
  if (report.included.files) {
    lines.push(
      `Included for paths built at run time: ${report.included.files} files (${report.included.folders
        .map((group) => `${group.folder}/ ${group.files}`)
        .join(", ")})`,
    );
  }
  const folders = report.assetFolders.filter((group) => group.folder !== ".");
  if (folders.length) {
    lines.push("Largest folders:");
    for (const group of report.assetFolders.slice(0, 5))
      lines.push(
        `  ${formatBytes(group.bytes).padStart(10)}  ${group.folder === "." ? "(top folder)" : `${group.folder}/`}, ${group.files} files`,
      );
  }
  if (report.overLimit) {
    lines.push(
      `Over 10 MB: email services may refuse it (Gmail allows 25 MB; many work accounts allow less). Nothing was left out.`,
      "To shrink it, offer to use fewer pictures, compress or resize the largest images to their displayed size",
      "(for example as WebP or JPEG), or keep only the font files in use. Then export again.",
    );
  } else {
    lines.push("Under the 10 MB email target.");
  }
  for (const item of report.removed) lines.push(`Left out: ${item.path} (${item.reason})`);
  if (report.unused.length) {
    const total = report.unused.reduce((sum, item) => sum + item.bytes, 0);
    lines.push(
      `Not included, because nothing refers to them by full path: ${report.unused.length} files, ${formatBytes(total)}, by folder:`,
    );
    for (const group of report.unusedFolders) {
      lines.push(
        `  ${formatBytes(group.bytes).padStart(10)}  ${group.folder === "." ? "(top folder)" : `${group.folder}/`}, ${group.files} files${group.suggestInclude ? `  <- scripts mention this folder; if the prototype builds paths into it, export again with --include ${group.folder}/` : ""}`,
      );
    }
    lines.push(
      "Files the prototype finds by building paths at run time load only when exported with --include <folder>.",
    );
  }
  for (const warning of report.warnings) lines.push(`Check: ${warning}`);
  return lines.join("\n");
}

function main(argv) {
  let args;
  try {
    args = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        name: { type: "string" },
        out: { type: "string" },
        entry: { type: "string" },
        snapshot: { type: "string" },
        include: { type: "string", multiple: true },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const { values, positionals } = args;
  if (values.help || positionals.length !== 1 || !values.name) {
    console.error(
      "Usage: node share-export.mjs <prototype-folder> --name <name> [--out <dir>] [--entry index.html] [--snapshot <label>] [--include <folder-or-glob> ...] [--json]",
    );
    return values.help ? 0 : 2;
  }
  try {
    const report = exportPrototype({ source: positionals[0], ...values });
    console.log(values.json ? JSON.stringify(report, null, 2) : formatReport(report));
    return 0;
  } catch (error) {
    console.error(error.message);
    return error instanceof ShareExportError ? 1 : 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
