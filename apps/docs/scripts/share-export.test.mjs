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
  assert.match(formatReport(report), /Not included, because nothing refers to them: 1 files/);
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
