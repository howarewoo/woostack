// Behavioral tests for the Prototype Publish helpers: bundle.mjs makes one self-contained page from a
// review-page folder or static build output, and publish.mjs writes it into a static-assets Worker folder.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  ASSET_LIMIT,
  BundleError,
  bundlePrototype,
  formatBundleReport,
} from "../../../skills/woostack-prototype/scripts/bundle.mjs";
import {
  ACCESS_MARKER,
  HEADERS,
  ROBOTS,
  formatReport,
  publish,
} from "../../../skills/woostack-prototype/scripts/publish.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SKILL = path.join(REPO_ROOT, "skills", "woostack-prototype");
const HELPER = path.join(SKILL, "scripts", "publish.mjs");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function makeFolder(t, files) {
  const root = await mkdtemp(path.join(os.tmpdir(), "woostack-publish-"));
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

test("the reference review page bundles to one page with the app inside and nothing left to fetch", async (t) => {
  const { source } = await makeFolder(t, await referenceFiles());
  const report = bundlePrototype({ source, snapshot: "checkpoint 1" });

  const html = report.html;
  assert.equal(report.bytes, Buffer.byteLength(html));
  assert.equal(report.overLimit, false);
  assert.deepEqual(report.pages, ["app.html"]);
  assert.match(
    html,
    /<meta name="prototype-snapshot" content="checkpoint 1; sha256 [0-9a-f]{12}; exported /,
  );
  assert.doesNotMatch(html, /How to open|attachment/);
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
  assert.match(formatBundleReport(report), /Largest assets[\s\S]*proto\.js \(used 2 times\)/);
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
  const report = bundlePrototype({ source });
  const html = report.html;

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
    formatBundleReport(report),
    /Not included, because nothing refers to them by full path: 1 files, 2\.0 KB, by folder:\n +2\.0 KB {2}img\/, 1 files\n/,
  );
});

test("network resources block the bundle with a reason", async (t) => {
  const { source } = await makeFolder(t, {
    "index.html": `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.example.com/css">
<link rel="preconnect" href="https://fonts.example.com"></head>
<body><a href="https://example.com/help">Help</a><img src="//cdn.example.com/x.png" alt=""></body></html>`,
  });
  assert.throws(
    () => bundlePrototype({ source }),
    (error) =>
      error instanceof BundleError &&
      error.problems.length === 2 &&
      error.problems.every((problem) => /from the network/.test(problem)),
  );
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
  const report = bundlePrototype({ source });
  const html = report.html;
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

  const plain = bundlePrototype({ source });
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
  assert.match(formatBundleReport(plain), /symbols\/, 2 files .*--include symbols\//);

  const report = bundlePrototype({ source, include: ["symbols/", "data/*.json"] });
  const html = report.html;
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
  assert.match(formatBundleReport(report), /Included for paths built at run time: 3 files/);
  assert.match(
    bundlePrototype({ source, include: ["missing/"] }).warnings.join("\n"),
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
  const report = bundlePrototype({ source, include: ["screens/symbols/"] });
  const html = report.html;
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
  const text = formatBundleReport({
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
  const report = bundlePrototype({ source });
  const html = report.html;
  assert.match(html, /img\.src = "data:image\/png;base64,/);
  assert.match(html, /new URL\("data:image\/svg\+xml;charset=utf-8,/);
  assert.deepEqual(report.unused, []);
});

async function makeWorker(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "woostack-publish-worker-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return path.join(dir, "prototypes");
}

const FIXED = new Date("2026-12-08T10:00:00Z");

// Set up a Worker folder and record that the user confirmed Access protects it.
function ready(worker, options = {}) {
  const setup = publish({ worker, ...options });
  publish({ worker, confirmAccess: true });
  return setup;
}

test("setup writes a static-assets Worker folder and prints the deploy and Access steps", async (t) => {
  const worker = await makeWorker(t);
  const report = publish({ worker, now: FIXED });
  const real = report.worker;

  assert.equal(report.mode, "setup");
  assert.deepEqual(report.written.map((file) => path.relative(real, file)).sort(), [
    "public/_headers",
    "public/robots.txt",
    "wrangler.jsonc",
  ]);
  const config = await readFile(path.join(real, "wrangler.jsonc"), "utf8");
  const parsed = JSON.parse(config.replace(/^\s*\/\/.*$/gm, ""));
  assert.deepEqual(parsed, {
    name: "prototypes",
    compatibility_date: "2026-12-08",
    workers_dev: true,
    preview_urls: false,
    assets: { directory: "./public" },
  });
  assert.equal("main" in parsed, false, "static assets only, no Worker code");
  assert.equal(await readFile(path.join(real, "public", "_headers"), "utf8"), HEADERS);
  assert.match(HEADERS, /^\/\*\n {2}X-Robots-Tag: noindex\n {2}Cache-Control: private\n/m);
  assert.equal(await readFile(path.join(real, "public", "robots.txt"), "utf8"), ROBOTS);
  assert.equal(ROBOTS, "User-agent: *\nDisallow: /\n");

  const text = formatReport(report);
  assert.ok(text.includes(`  cd ${real} && npx wrangler deploy\n`));
  assert.match(text, /Nothing is deployed/);
  assert.match(text, /Identity providers > Add an identity provider > One-time PIN/);
  assert.match(text, /Include > Emails/);
  assert.match(text, /Never allow by\s+"Login Methods: One-time PIN" alone/);
  assert.match(
    text,
    /Workers & Pages > prototypes > Access > Worker Access > Enable access\. Set Scope to All traffic/,
  );
  assert.match(text, /Session duration to 7 days/);
  assert.equal(report.accessConfirmed, false);
  assert.match(text, /no snapshot can be published into this folder until Access is\s+confirmed/);
  assert.ok(text.includes(`--worker ${real} --confirm-access`));
  assert.match(
    text,
    /only after the user reports seeing the Access sign-in page in step 5, never on your\s+own/,
  );

  const accounted = publish({ worker: await makeWorker(t), accountId: "abc123", now: FIXED });
  assert.match(
    await readFile(path.join(accounted.worker, "wrangler.jsonc"), "utf8"),
    /"account_id": "abc123"/,
  );
});

test("publishing puts the snapshot at /<prototype>/<snapshot>/ as one page", async (t) => {
  const { source } = await makeFolder(t, await referenceFiles());
  const worker = await makeWorker(t);
  ready(worker, { now: FIXED });
  const report = publish({
    source,
    worker,
    prototype: "Order status notice",
    snapshot: "Checkpoint 1",
    now: FIXED,
  });

  assert.equal(report.path, "/order-status-notice/checkpoint-1/");
  assert.equal(
    report.file,
    path.join(report.worker, "public", "order-status-notice", "checkpoint-1", "index.html"),
  );
  const html = await readFile(report.file, "utf8");
  assert.match(html, /<meta name="prototype-snapshot" content="Checkpoint 1; sha256 [0-9a-f]{12};/);
  assert.deepEqual(Object.keys(sharePages(html)), ["app.html"]);
  assert.deepEqual(report.snapshots, ["order-status-notice/checkpoint-1"]);
  assert.equal("html" in report.bundle, false);

  const text = formatReport(report);
  assert.match(text, /^Published \/order-status-notice\/checkpoint-1\/ \(\d+\.\d KB\)/);
  assert.ok(text.includes(`  cd ${report.worker} && npx wrangler deploy\n`));
  assert.match(
    text,
    /Link after the deploy: https:\/\/prototypes\.<your-subdomain>\.workers\.dev\/order-status-notice\/checkpoint-1\//,
  );
  assert.match(text, /Access protects the Worker/);
});

test("re-publishing adds a snapshot and keeps older ones and the Worker files", async (t) => {
  const { source } = await makeFolder(t, await referenceFiles());
  const worker = await makeWorker(t);
  const setup = ready(worker, { now: FIXED });
  const config = path.join(setup.worker, "wrangler.jsonc");
  // A custom domain added by hand stays.
  const custom = (await readFile(config, "utf8")).replace(
    '"preview_urls": false,',
    '"preview_urls": false,\n  "routes": [{ "pattern": "proto.example.com", "custom_domain": true }],',
  );
  await writeFile(config, custom);

  const first = publish({ source, worker, prototype: "board", snapshot: "v1", now: FIXED });
  const firstHtml = await readFile(first.file, "utf8");
  await writeFile(
    path.join(source, "app.html"),
    (await readFile(path.join(source, "app.html"), "utf8")).replace("Orders", "All orders"),
  );
  const second = publish({ source, worker, prototype: "board", snapshot: "v2", now: FIXED });
  const other = publish({ source, worker, prototype: "settings", snapshot: "v1", now: FIXED });

  assert.deepEqual(other.snapshots, ["board/v1", "board/v2", "settings/v1"]);
  assert.equal(await readFile(first.file, "utf8"), firstHtml);
  assert.notEqual(await readFile(second.file, "utf8"), firstHtml);
  assert.equal(await readFile(config, "utf8"), custom);
  assert.deepEqual(second.written, [second.file]);
  assert.equal(publish({ worker }).kept.length, 3);

  assert.throws(
    () => publish({ source, worker, prototype: "board", snapshot: "v1" }),
    (error) => error instanceof BundleError && /already published/.test(error.message),
  );
  assert.equal(await readFile(first.file, "utf8"), firstHtml);
});

test("publishing is blocked before setup, inside the prototype, and over 25 MiB", async (t) => {
  const { source } = await makeFolder(t, await referenceFiles());
  const fresh = await makeWorker(t);
  assert.throws(
    () => publish({ source, worker: fresh, prototype: "board", snapshot: "v1" }),
    (error) => error instanceof BundleError && /set it up first/.test(error.message),
  );
  await assert.rejects(readFile(path.join(fresh, "public", "board", "v1", "index.html")));
  assert.throws(
    () => publish({ source, worker: path.join(source, "out"), prototype: "b", snapshot: "v1" }),
    (error) => error instanceof BundleError && /apart/.test(error.message),
  );

  const worker = await makeWorker(t);
  ready(worker);
  const { source: big } = await makeFolder(t, {
    "index.html":
      '<!doctype html><html><head></head><body><img src="photo.jpg" alt=""></body></html>',
    "photo.jpg": Buffer.alloc(ASSET_LIMIT, 7),
  });
  assert.throws(
    () => publish({ source: big, worker, prototype: "big", snapshot: "v1" }),
    (error) =>
      error instanceof BundleError &&
      /over the 25\.00 MB a Worker serves as one file/.test(error.message) &&
      /MB {2}photo\.jpg/.test(error.message) &&
      /Nothing was left out/.test(error.message),
  );
  await assert.rejects(readFile(path.join(worker, "public", "big", "v1", "index.html")));
});

test("publishing refuses until Access is confirmed, even with wrangler.jsonc in place", async (t) => {
  const { source } = await makeFolder(t, await referenceFiles());
  const worker = await makeWorker(t);
  assert.throws(
    () => publish({ worker, confirmAccess: true }),
    (error) =>
      error instanceof BundleError && /set it up with --worker alone first/.test(error.message),
  );
  const setup = publish({ worker, now: FIXED });
  assert.ok(setup.written.some((file) => file.endsWith("wrangler.jsonc")));
  assert.throws(
    () => publish({ source, worker, prototype: "board", snapshot: "v1" }),
    (error) =>
      error instanceof BundleError &&
      /Access is not confirmed/.test(error.message) &&
      /only after the user reports seeing the Access sign-in page/.test(error.message) &&
      /--confirm-access/.test(error.message),
  );
  await assert.rejects(readFile(path.join(setup.worker, "public", "board", "v1", "index.html")));
  assert.deepEqual(publish({ worker }).snapshots, []);

  const confirmed = publish({ worker, confirmAccess: true, now: FIXED });
  const marker = path.join(setup.worker, ACCESS_MARKER);
  assert.deepEqual(confirmed.written, [marker]);
  assert.match(await readFile(marker, "utf8"), /^2026-12-08T10:00:00\.000Z The user confirmed/);
  assert.match(formatReport(confirmed), /Recorded that Access protects all traffic/);
  assert.deepEqual(publish({ worker, confirmAccess: true }).kept, [marker]);
  assert.match(formatReport(publish({ worker })), /Access is already confirmed/);

  const report = publish({ source, worker, prototype: "board", snapshot: "v1" });
  assert.deepEqual(report.snapshots, ["board/v1"]);
  assert.equal(path.dirname(marker), report.worker, "the marker stays outside public/");
});

test("a kept _headers file without the required headers is flagged", async (t) => {
  const worker = await makeWorker(t);
  const setup = publish({ worker });
  await writeFile(path.join(setup.worker, "public", "_headers"), "/*\n  X-Frame-Options: DENY\n");
  const again = publish({ worker });
  assert.equal(again.warnings.length, 2);
  assert.match(formatReport(again), /Check: .*_headers is missing "X-Robots-Tag: noindex"/);
});

test("the command line prints the deploy command and exits 1 when blocked or 2 when misused", async (t) => {
  const { source } = await makeFolder(t, {
    "index.html": "<!doctype html><html><head></head><body><p>Hi</p></body></html>",
  });
  const worker = await makeWorker(t);
  const run = (args) => execFileSync(process.execPath, [HELPER, ...args], { encoding: "utf8" });
  assert.match(run(["--worker", worker]), /Nothing is deployed[\s\S]*npx wrangler deploy/);
  const status = (args) => {
    try {
      execFileSync(process.execPath, [HELPER, ...args], { stdio: "pipe" });
      return 0;
    } catch (error) {
      return error.status;
    }
  };
  assert.equal(status([source, "--worker", worker, "--prototype", "cli", "--snapshot", "one"]), 1);
  assert.equal(status([source, "--worker", worker, "--confirm-access"]), 2);
  assert.match(run(["--worker", worker, "--confirm-access"]), /Recorded that Access protects/);
  const output = run([source, "--worker", worker, "--prototype", "cli", "--snapshot", "one"]);
  assert.match(output, /^Published \/cli\/one\/ \(\d+ B\)/);
  assert.match(output, /\n {2}cd .* && npx wrangler deploy\n/);
  const json = JSON.parse(
    run([source, "--worker", worker, "--prototype", "cli", "--snapshot", "two", "--json"]),
  );
  assert.deepEqual(json.snapshots, ["cli/one", "cli/two"]);

  assert.equal(status([source]), 2);
  assert.equal(status([source, "--worker", worker, "--prototype", "cli"]), 2);
  assert.equal(status([source, "--worker", worker, "--prototype", "cli", "--snapshot", "one"]), 1);
  const { source: remote } = await makeFolder(t, {
    "index.html":
      '<!doctype html><html><body><script src="https://cdn.example.com/x.js"></script></body></html>',
  });
  assert.equal(status([remote, "--worker", worker, "--prototype", "r", "--snapshot", "1"]), 1);
});
