#!/usr/bin/env node
// Share export: inline a static prototype folder (a review page or any static build output) into one
// self-contained HTML file that opens from an email attachment with no network. No dependencies.
//
//   node share-export.mjs <prototype-folder> --name <name> [--out <dir>] [--entry index.html]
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

export function exportPrototype({
  source,
  name,
  out,
  entry = "index.html",
  snapshot,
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

  function dataUri(file, from) {
    if (uris.has(file)) {
      const uri = uris.get(file);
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
    const ext = path.extname(file).toLowerCase();
    const mime = MIME[ext] ?? "application/octet-stream";
    let uri;
    if (ext === ".css")
      uri = `data:text/css;charset=utf-8,${encodeURIComponent(processCss(read(file).toString("utf8"), file))}`;
    else if (ext === ".js" || ext === ".mjs")
      uri = `data:text/javascript;charset=utf-8,${encodeURIComponent(processJs(file))}`;
    else if (TEXT_TYPES.has(ext))
      uri = `data:${mime};charset=utf-8,${encodeURIComponent(read(file).toString("utf8"))}`;
    else uri = `data:${mime};base64,${read(file).toString("base64")}`;
    active.delete(file);
    uris.set(file, uri);
    use(file, assetBytes(file));
    return uri;
  }

  // Approximate bytes a file adds per use: its text, or its base64 size for binary files.
  function assetBytes(file) {
    const size = read(file).length;
    return TEXT_TYPES.has(path.extname(file).toLowerCase()) ? size : Math.ceil(size / 3) * 4;
  }

  function processJsText(text, file) {
    const dir = path.dirname(file);
    findPages(text, dir);
    for (const [, url] of text.matchAll(REMOTE_LITERAL)) {
      if (!/^\/\/\s/.test(url))
        warnings.push(
          `${rel(file)} mentions ${url}; confirm it is only a link, since nothing is fetched`,
        );
    }
    return text.replace(PATH_LITERAL, (whole, quote, ref, suffix = "") => {
      const found = resolve(ref, dir);
      if (!found.file || found.file === file) return whole;
      if (PAGE_EXT.has(path.extname(found.file).toLowerCase())) return whole;
      if (REVIEW_TOOL.test(found.file)) return whole;
      const hash = suffix.startsWith("#") ? suffix : "";
      return `${quote}${dataUri(found.file, file)}${hash}${quote}`;
    });
  }

  function processJs(file) {
    if (!texts.has(file)) texts.set(file, processJsText(read(file).toString("utf8"), file));
    return texts.get(file);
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
      if (src === undefined)
        return `${renderTag("script", attrs)}${escapeScript(processJsText(content, file))}</script>`;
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
      const isModule = (attrValue(attrs, "type") ?? "").toLowerCase() === "module";
      if (!isModule && attrs.some((attr) => attr.lower === "defer")) {
        // Keep deferred classic scripts deferred: an inline script would run before the page is parsed.
        return `${renderTag("script", [...kept, { name: "src", value: dataUri(found.file, file), changed: true }])}</script>`;
      }
      const code = processJs(found.file);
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
      if (isEntry && tag === "head" && !sawHead) {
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

    if (isEntry && !sawHead)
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
  html = html.replace("\u0000SHARE_HEAD\u0000", head);

  writeFileSync(outFile, html);
  const bytes = Buffer.byteLength(html);
  const usedFiles = new Set(included.keys());
  const unused = walk(root)
    .map((file) => realpathSync(file))
    .filter((file) => !usedFiles.has(file) && !leftOut.has(file) && file !== outFile)
    .map((file) => ({ path: rel(file), bytes: statSync(file).size }))
    .sort((a, b) => b.bytes - a.bytes);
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
      `Not included, because nothing refers to them: ${report.unused.length} files, ${formatBytes(total)}: ${report.unused
        .slice(0, 6)
        .map((item) => item.path)
        .join(", ")}${report.unused.length > 6 ? ", ..." : ""}`,
      "If the prototype builds any of these paths at run time, write the full paths in its code or data and export again.",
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
      "Usage: node share-export.mjs <prototype-folder> --name <name> [--out <dir>] [--entry index.html] [--snapshot <label>] [--json]",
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
