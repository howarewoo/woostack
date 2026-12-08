// Behavioral tests for the Prototype share-export helper: one self-contained HTML file from a
// review-page folder or static build output, with nothing fetched and a size report.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  SIZE_LIMIT,
  ShareExportError,
  exportPrototype,
  formatReport,
} from "../../../skills/woostack-prototype/scripts/share-export.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SKILL = path.join(REPO_ROOT, "skills", "woostack-prototype");
const HELPER = path.join(SKILL, "scripts", "share-export.mjs");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function makeFolder(t, files) {
  const root = await mkdtemp(path.join(os.tmpdir(), "woostack-share-export-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, "proto");
  for (const [name, body] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(source, name)), { recursive: true });
    await writeFile(path.join(source, name), body);
  }
  return { root, source };
}

async function referenceFiles() {
  const markdown = await readFile(path.join(SKILL, "references", "review-page.md"), "utf8");
  const files = {};
  for (const name of ["proto.js", "app.html", "index.html"]) {
    const match = new RegExp(
      `\`${name.replace(".", "\\.")}\`:\\n\\n\`\`\`\\w+\\n([\\s\\S]*?)\\n\`\`\``,
    ).exec(markdown);
    assert.ok(match, `review-page.md has a ${name} block`);
    files[name] = `${match[1]}\n`;
  }
  return files;
}

const sharePages = (html) =>
  JSON.parse(
    /<script type="application\/json" id="share-pages">([\s\S]*?)<\/script>/.exec(html)[1],
  );

test("the reference review page exports to one file with the app inside and nothing left to fetch", async (t) => {
  const { root, source } = await makeFolder(t, await referenceFiles());
  const report = exportPrototype({ source, name: "Order status notice", snapshot: "checkpoint 1" });

  assert.equal(report.file, path.join(await realRoot(root), "order-status-notice-prototype.html"));
  const html = await readFile(report.file, "utf8");
  assert.equal(report.bytes, Buffer.byteLength(html));
  assert.equal(report.overLimit, false);
  assert.deepEqual(report.pages, ["app.html"]);
  assert.match(
    html,
    /<meta name="prototype-snapshot" content="checkpoint 1; sha256 [0-9a-f]{12}; exported /,
  );
  assert.match(html, /id="share-how-to-open"[\s\S]*How to open:[\s\S]*open the file on a computer/);
  assert.doesNotMatch(html, /<script[^>]*\ssrc=/);
  assert.doesNotMatch(html, /https?:\/\//);
  // The shim maps the frames' app.html to srcdoc; the app carries its own inlined proto.js.
  assert.match(html, /HTMLIFrameElement\.prototype/);
  const app = sharePages(html)["app.html"];
  assert.match(app, /window\.PROTO = \{/);
  assert.match(app, /data-proto-variant="quiet"/);
  assert.doesNotMatch(app, /<script src=/);
  assert.match(html, /class="menu"/);
  assert.deepEqual(
    report.assets.map((asset) => asset.path),
    ["proto.js", "app.html"],
  );
  assert.match(formatReport(report), /Largest assets[\s\S]*proto\.js \(used 2 times\)/);
});

test("only referenced assets go in, review-only tooling stays out, and both are reported", async (t) => {
  const { source } = await makeFolder(t, {
    "index.html": `<!doctype html><html><head><link rel="stylesheet" href="css/site.css">
<script src="vendor/axe.min.js"></script><script data-proto-review-only>runAudit()</script>
<link rel="preload" href="img/used.png" as="image"></head>
<body><img src="img/used.png" alt=""><img srcset="img/used.png 1x, img/used@2x.png 2x" alt="">
<div style="background: url('img/bg.png')"></div><script src="app.js"></script></body></html>`,
    "css/site.css":
      "@font-face { font-family: X; src: url(../fonts/x.woff2) format('woff2'); }\nbody { color: red }",
    "fonts/x.woff2": "font-bytes",
    "img/used.png": PNG,
    "img/used@2x.png": PNG,
    "img/bg.png": PNG,
    "img/unused.png": Buffer.alloc(2048),
    "vendor/axe.min.js": "window.axe = {}",
    "app.js":
      'const SYMBOLS = ["img/symbol.png"]; const label = "img/missing.png"; console.log("</script>");',
    "img/symbol.png": PNG,
  });
  const report = exportPrototype({ source, name: "assets" });
  const html = await readFile(report.file, "utf8");

  for (const name of [
    "img/used.png",
    "img/used@2x.png",
    "img/bg.png",
    "img/symbol.png",
    "fonts/x.woff2",
    "css/site.css",
    "app.js",
  ]) {
    assert.ok(
      report.assets.some((asset) => asset.path === name),
      `${name} included`,
    );
  }
  assert.doesNotMatch(html, /img\/used\.png|img\/bg\.png|img\/symbol\.png|x\.woff2|axe|runAudit/);
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /"img\/missing\.png"/);
  assert.match(html, /console\.log\("<\\\/script>"\)/);
  assert.deepEqual(report.removed.map((item) => item.reason).sort(), [
    "review-only tooling",
    "review-only tooling",
  ]);
  assert.deepEqual(
    report.unused.map((item) => item.path),
    ["img/unused.png"],
  );
  assert.match(
    formatReport(report),
    /Not included, because nothing refers to them by full path: 1 files, 2\.0 KB, by folder:\n +2\.0 KB {2}img\/, 1 files\n/,
  );
});

test("network resources block the export with a reason and write nothing", async (t) => {
  const { root, source } = await makeFolder(t, {
    "index.html": `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.example.com/css">
<link rel="preconnect" href="https://fonts.example.com"></head>
<body><a href="https://example.com/help">Help</a><img src="//cdn.example.com/x.png" alt=""></body></html>`,
  });
  assert.throws(
    () => exportPrototype({ source, name: "remote" }),
    (error) =>
      error instanceof ShareExportError &&
      error.problems.length === 2 &&
      error.problems.every((problem) => /from the network/.test(problem)),
  );
  await assert.rejects(readFile(path.join(root, "remote-prototype.html")));
});

test("a file over 10 MB is flagged with the largest assets and nothing is dropped", async (t) => {
  const big = Buffer.alloc(SIZE_LIMIT, 7);
  const { source } = await makeFolder(t, {
    "index.html":
      '<!doctype html><html><head></head><body><img src="photo.jpg" alt=""><img src="small.png" alt=""></body></html>',
    "photo.jpg": big,
    "small.png": PNG,
  });
  const report = exportPrototype({ source, name: "big" });
  assert.equal(report.overLimit, true);
  assert.ok(report.bytes > SIZE_LIMIT);
  assert.equal(report.assets[0].path, "photo.jpg");
  const html = await readFile(report.file, "utf8");
  assert.ok(html.includes(big.toString("base64")));
  const text = formatReport(report);
  assert.match(text, /Over 10 MB[\s\S]*Nothing was left out[\s\S]*fewer pictures/);
  assert.match(text, /MB {2}photo\.jpg/);
});

test("static build output with root-relative module chunks inlines into one file", async (t) => {
  const { source } = await makeFolder(t, {
    "index.html": `<!doctype html><html><head><script type="module" crossorigin src="/assets/index-abc.js"></script>
<link rel="modulepreload" href="/assets/chunk-def.js"><link rel="icon" href="/favicon.svg"></head><body><div id="app"></div></body></html>`,
    "assets/index-abc.js":
      'import { hello } from "./chunk-def.js"; document.getElementById("app").textContent = hello;',
    "assets/chunk-def.js":
      'export const hello = "hi"; export const logo = new URL("logo.svg", import.meta.url);',
    "assets/logo.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
    "favicon.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
  });
  const report = exportPrototype({ source, name: "Built App!" });
  const html = await readFile(report.file, "utf8");
  assert.equal(path.basename(report.file), "built-app-prototype.html");
  assert.match(
    html,
    /<script type="module">import \{ hello \} from "data:text\/javascript;charset=utf-8,/,
  );
  assert.match(html, /<link rel="icon" href="data:image\/svg\+xml;charset=utf-8,/);
  assert.doesNotMatch(html, /modulepreload|\/assets\//);
  assert.deepEqual(report.unused, []);
});

test("paths built at run time load from folders named with --include", async (t) => {
  const files = {
    "index.html":
      '<!doctype html><html><head><script src="js/app.js"></script></head><body><div id="board"></div></body></html>',
    "js/app.js": [
      "const symSrc = (s) => `symbols/${s}.svg`;",
      'document.getElementById("board").innerHTML = ["cat", "dog"].map((s) => `<img src="${symSrc(s)}" alt="">`).join("");',
      "fetch(`data/${'words'}.json`);",
    ].join("\n"),
    "symbols/cat.svg": '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>',
    "symbols/dog.svg": '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>',
    "data/words.json": '["hi"]',
    "screenshots/board.png": PNG,
  };
  const { source } = await makeFolder(t, files);

  const plain = exportPrototype({ source, name: "plain" });
  assert.equal(plain.included.files, 0);
  const symbols = plain.unusedFolders.find((group) => group.folder === "symbols");
  assert.deepEqual(
    { files: symbols.files, suggest: symbols.suggestInclude },
    { files: 2, suggest: true },
  );
  assert.equal(
    plain.unusedFolders.find((group) => group.folder === "screenshots").suggestInclude,
    false,
  );
  assert.match(formatReport(plain), /symbols\/, 2 files .*--include symbols\//);

  const report = exportPrototype({ source, name: "board", include: ["symbols/", "data/*.json"] });
  const html = await readFile(report.file, "utf8");
  const assets = JSON.parse(
    /<script type="application\/json" id="share-assets">([\s\S]*?)<\/script>/.exec(html)[1],
  );
  assert.deepEqual(Object.keys(assets).sort(), [
    "data/words.json",
    "symbols/cat.svg",
    "symbols/dog.svg",
  ]);
  assert.deepEqual(assets["symbols/cat.svg"], { m: "image/svg+xml", t: files["symbols/cat.svg"] });
  assert.match(html, /__shareAssets/);
  assert.match(html, /patch\(Element\.prototype, "innerHTML", swapHtml\)/);
  assert.match(html, /window\.fetch = function/);
  assert.equal(report.included.files, 3);
  assert.deepEqual(
    report.unusedFolders.map((group) => group.folder),
    ["screenshots"],
  );
  assert.match(formatReport(report), /Included for paths built at run time: 3 files/);
  assert.match(
    exportPrototype({ source, name: "none", include: ["missing/"] }).warnings.join("\n"),
    /--include missing\/ matched no files/,
  );
});

test("included assets resolve from the folder of the page that builds the path", async (t) => {
  const { source } = await makeFolder(t, {
    "index.html":
      '<!doctype html><html><head></head><body><iframe src="screens/board.html"></iframe></body></html>',
    "screens/board.html":
      '<!doctype html><html><head></head><body><script>const s = "cat"; document.body.innerHTML = `<img src="symbols/${s}.svg">`;</script></body></html>',
    "screens/symbols/cat.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
  });
  const report = exportPrototype({ source, name: "nested", include: ["screens/symbols/"] });
  const html = await readFile(report.file, "utf8");
  const assets = JSON.parse(
    /<script type="application\/json" id="share-assets">([\s\S]*?)<\/script>/.exec(html)[1],
  );
  assert.deepEqual(Object.keys(assets), ["screens/symbols/cat.svg"]);
  const entryShim = html.slice(html.indexOf('id="share-assets"'));
  assert.match(entryShim, /new URL\(text, "https:\/\/share\.invalid\/"\)/);
  const board = sharePages(html)["screens/board.html"];
  assert.match(board, /new URL\(text, "https:\/\/share\.invalid\/screens\/"\)/);
});

test("the report groups files nothing refers to by folder with counts and sizes", () => {
  const text = formatReport({
    file: "/tmp/x-prototype.html",
    bytes: 2048,
    overLimit: false,
    snapshot: { label: "x", sha256: "abc", exported: "now" },
    pages: [],
    assets: [],
    assetFolders: [],
    included: { files: 0, folders: [] },
    removed: [],
    unused: [
      { path: "shots/a.png", bytes: 3 * 1024 * 1024 },
      { path: "shots/b.png", bytes: 1024 * 1024 },
      { path: "pics/c.svg", bytes: 2048 },
    ],
    unusedFolders: [
      { folder: "shots", files: 2, bytes: 4 * 1024 * 1024, suggestInclude: false },
      { folder: "pics", files: 1, bytes: 2048, suggestInclude: true },
    ],
    warnings: [],
  });
  assert.match(text, /nothing refers to them by full path: 3 files, 4\.00 MB, by folder:/);
  assert.match(text, / 4\.00 MB {2}shots\/, 2 files\n/);
  assert.match(
    text,
    / 2\.0 KB {2}pics\/, 1 files {2}<- scripts mention this folder.*--include pics\//,
  );
});

test("classic scripts resolve paths from the page, modules from their own folder", async (t) => {
  const { source } = await makeFolder(t, {
    "index.html":
      '<!doctype html><html><head><script src="js/app.js"></script><script type="module" src="js/mod.js"></script></head><body></body></html>',
    "js/app.js": 'const img = new Image(); img.src = "img/a.png";',
    "js/mod.js": 'export const logo = new URL("logo.svg", import.meta.url).href;',
    "js/logo.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
    "img/a.png": PNG,
  });
  const report = exportPrototype({ source, name: "paths" });
  const html = await readFile(report.file, "utf8");
  assert.match(html, /img\.src = "data:image\/png;base64,/);
  assert.match(html, /new URL\("data:image\/svg\+xml;charset=utf-8,/);
  assert.deepEqual(report.unused, []);
});

test("the command line reports size and exits 1 when blocked or 2 when misused", async (t) => {
  const { source } = await makeFolder(t, {
    "index.html": "<!doctype html><html><head></head><body><p>Hi</p></body></html>",
  });
  const output = execFileSync(process.execPath, [HELPER, source, "--name", "cli"], {
    encoding: "utf8",
  });
  assert.match(output, /^Wrote .*cli-prototype\.html \(\d+(\.\d+)? (B|KB)\)/);
  assert.match(output, /Under the 10 MB email target/);

  const usage = (args) => {
    try {
      execFileSync(process.execPath, [HELPER, ...args], { stdio: "pipe" });
      return 0;
    } catch (error) {
      return error.status;
    }
  };
  assert.equal(usage([source]), 2);
  const { source: remote } = await makeFolder(t, {
    "index.html":
      '<!doctype html><html><body><script src="https://cdn.example.com/x.js"></script></body></html>',
  });
  assert.equal(usage([remote, "--name", "remote"]), 1);
});

async function realRoot(root) {
  const { realpath } = await import("node:fs/promises");
  return realpath(root);
}
