#!/usr/bin/env node
// Publish: write a prototype snapshot into a static-assets Worker folder for sharing as a link
// behind Cloudflare Access. It never deploys and never touches a Cloudflare account. No dependencies.
//
//   Set up the Worker folder (once):
//     node publish.mjs --worker <worker-folder> [--name prototypes] [--account-id <id>]
//   Record that the user deployed it and confirmed Access protects all of its traffic (once):
//     node publish.mjs --worker <worker-folder> --confirm-access
//   Publish a snapshot into it:
//     node publish.mjs <prototype-folder> --worker <worker-folder> --prototype <name>
//       --snapshot <label> [--entry index.html] [--include <folder-or-glob> ...] [--json]
//
// The folder holds wrangler.jsonc (static assets only), public/_headers, public/robots.txt, and
// each snapshot as one file at public/<prototype>/<snapshot>/index.html. Publishing adds a
// snapshot and never removes or changes older ones. Publishing stops until Access is confirmed, so
// the first deploy serves only robots.txt and no snapshot is ever live without sign-in.
// Exit codes: 0 written, 1 blocked (nothing written), 2 invalid invocation.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  ASSET_LIMIT,
  BundleError,
  bundlePrototype,
  formatBundleReport,
  formatBytes,
} from "./bundle.mjs";

export const HEADERS = `# Every response: keep prototypes out of search results and shared caches.
/*
  X-Robots-Tag: noindex
  Cache-Control: private
  Referrer-Policy: no-referrer
`;
export const ROBOTS = "User-agent: *\nDisallow: /\n";
const REQUIRED_HEADERS = ["X-Robots-Tag: noindex", "Cache-Control: private"];
// Outside public/, so it is never uploaded. Only --confirm-access writes it.
export const ACCESS_MARKER = ".access-confirmed";

export class PublishError extends BundleError {}

export const slug = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export function wranglerConfig({ name = "prototypes", accountId, now = new Date() } = {}) {
  const config = {
    name,
    ...(accountId ? { account_id: accountId } : {}),
    compatibility_date: now.toISOString().slice(0, 10),
    workers_dev: true,
    preview_urls: false,
    assets: { directory: "./public" },
  };
  return `// The prototypes Worker: static assets only, with no Worker code. Each snapshot is one file at
// /<prototype>/<snapshot>/. Cloudflare Access protects every URL of this Worker.
${JSON.stringify(config, null, 2)}
`;
}

const quote = (value) => (/^[\w./:@-]+$/.test(value) ? value : `'${value.replace(/'/g, "'\\''")}'`);

function listSnapshots(publicDir) {
  const found = [];
  if (!existsSync(publicDir)) return found;
  for (const prototype of readdirSync(publicDir, { withFileTypes: true })) {
    if (!prototype.isDirectory()) continue;
    for (const snapshot of readdirSync(path.join(publicDir, prototype.name), {
      withFileTypes: true,
    })) {
      if (
        snapshot.isDirectory() &&
        existsSync(path.join(publicDir, prototype.name, snapshot.name, "index.html"))
      )
        found.push(`${prototype.name}/${snapshot.name}`);
    }
  }
  return found.sort();
}

// Resolve through existing parents so a folder that doesn't exist yet still compares correctly.
function realish(target) {
  const resolved = path.resolve(target);
  let base = resolved;
  while (!existsSync(base)) base = path.dirname(base);
  return path.join(realpathSync(base), path.relative(base, resolved));
}

const inside = (child, parent) => child === parent || child.startsWith(parent + path.sep);

export function publish({
  source,
  worker,
  prototype,
  snapshot,
  entry,
  include,
  name = "prototypes",
  accountId,
  confirmAccess = false,
  now = new Date(),
}) {
  if (!worker) throw new TypeError("worker folder is required");
  if (!slug(name) || slug(name) !== name)
    throw new TypeError("name must use lowercase letters, digits and dashes");
  const workerDir = realish(worker);
  const publicDir = path.join(workerDir, "public");
  const configFile = path.join(workerDir, "wrangler.jsonc");
  const headersFile = path.join(publicDir, "_headers");
  const robotsFile = path.join(publicDir, "robots.txt");
  const markerFile = path.join(workerDir, ACCESS_MARKER);
  const warnings = [];

  if (confirmAccess) {
    if (source) throw new TypeError("--confirm-access takes no prototype folder");
    if (!existsSync(configFile))
      throw new PublishError([
        `no Worker folder at ${workerDir} yet; set it up with --worker alone first`,
      ]);
    const already = existsSync(markerFile);
    if (!already)
      writeFileSync(
        markerFile,
        `${now.toISOString()} The user confirmed this Worker is deployed and Access protects all of its traffic.\n`,
      );
    return {
      mode: "confirm",
      worker: workerDir,
      name: workerName(configFile, name),
      written: already ? [] : [markerFile],
      kept: already ? [markerFile] : [],
      accessConfirmed: true,
      snapshots: listSnapshots(publicDir),
      command: deployCommand(workerDir),
      warnings,
    };
  }

  if (!source) {
    mkdirSync(publicDir, { recursive: true });
    const written = [];
    const kept = [];
    for (const [file, body] of [
      [configFile, wranglerConfig({ name, accountId, now })],
      [headersFile, HEADERS],
      [robotsFile, ROBOTS],
    ]) {
      if (existsSync(file)) kept.push(file);
      else {
        writeFileSync(file, body);
        written.push(file);
      }
    }
    checkHeaders(headersFile, warnings);
    if (kept.includes(configFile) && (accountId || name !== "prototypes"))
      warnings.push(
        `${configFile} already exists and was kept; edit it to change the name or account`,
      );
    return {
      mode: "setup",
      worker: workerDir,
      name: workerName(configFile, name),
      written,
      kept,
      accessConfirmed: existsSync(markerFile),
      confirmCommand: confirmCommand(workerDir),
      snapshots: listSnapshots(publicDir),
      command: deployCommand(workerDir),
      warnings,
    };
  }

  const prototypeSlug = slug(prototype);
  const snapshotSlug = slug(snapshot);
  if (!prototypeSlug) throw new TypeError("prototype name is required");
  if (!snapshotSlug) throw new TypeError("snapshot label is required");
  const root = realish(source);
  if (inside(workerDir, root) || inside(root, workerDir))
    throw new PublishError([
      `keep the Worker folder ${workerDir} and the prototype folder ${root} apart; neither may contain the other`,
    ]);
  if (!existsSync(configFile))
    throw new PublishError([
      `no Worker folder at ${workerDir} yet; set it up first with --worker alone, deploy it and turn on Access, then confirm it with --confirm-access, so no snapshot is ever live without sign-in`,
    ]);
  if (!existsSync(markerFile))
    throw new PublishError([
      `Access is not confirmed for ${workerDir}; the user deploys the Worker as set up, protects all of its traffic with Access, and opens it in a private window. Run this only after the user reports seeing the Access sign-in page there, never on your own: ${confirmCommand(workerDir)}`,
    ]);
  const target = path.join(publicDir, prototypeSlug, snapshotSlug);
  const urlPath = `/${prototypeSlug}/${snapshotSlug}/`;
  if (existsSync(target))
    throw new PublishError([
      `${urlPath} is already published and snapshots never change; publish this version under a new snapshot label`,
    ]);

  const bundle = bundlePrototype({ source: root, entry, include, snapshot, now });
  if (bundle.overLimit)
    throw new PublishError([
      `the snapshot is ${formatBytes(bundle.bytes)}, over the ${formatBytes(ASSET_LIMIT)} a Worker serves as one file\n${formatBundleReport(bundle)}`,
    ]);

  mkdirSync(target, { recursive: true });
  const file = path.join(target, "index.html");
  writeFileSync(file, bundle.html);
  const written = [file];
  for (const [extra, body] of [
    [headersFile, HEADERS],
    [robotsFile, ROBOTS],
  ]) {
    if (!existsSync(extra)) {
      writeFileSync(extra, body);
      written.push(extra);
    }
  }
  checkHeaders(headersFile, warnings);
  const { html, ...details } = bundle;
  return {
    mode: "publish",
    worker: workerDir,
    name: workerName(configFile, name),
    written,
    kept: [],
    file,
    path: urlPath,
    bundle: details,
    snapshots: listSnapshots(publicDir),
    command: deployCommand(workerDir),
    warnings: [...warnings, ...bundle.warnings],
  };
}

function checkHeaders(file, warnings) {
  const text = readFileSync(file, "utf8");
  for (const line of REQUIRED_HEADERS)
    if (!text.includes(line)) warnings.push(`${file} is missing "${line}"; add it under /*`);
}

function workerName(configFile, fallback) {
  const match = /"name"\s*:\s*"([^"]+)"/.exec(readFileSync(configFile, "utf8"));
  return match ? match[1] : fallback;
}

const deployCommand = (workerDir) => `cd ${quote(workerDir)} && npx wrangler deploy`;
const confirmCommand = (workerDir) =>
  `node ${quote(fileURLToPath(import.meta.url))} --worker ${quote(workerDir)} --confirm-access`;

const ACCESS_STEPS = (name) => [
  "In the project's own Cloudflare account, which Publish never changes:",
  "  1. Zero Trust: if it is not on yet, choose a team name and the Zero Trust Free plan.",
  "  2. Zero Trust > Integrations > Identity providers > Add an identity provider > One-time PIN.",
  "  3. Zero Trust > Access controls > Policies > Add a policy: Include > Emails, each",
  "     collaborator's address (Emails ending in for a whole organization), Action Allow, then Save",
  '     policy. Never allow by "Login Methods: One-time PIN" alone: that lets in anyone with an',
  "     email address.",
  `  4. Workers & Pages > ${name} > Access > Worker Access > Enable access. Set Scope to All traffic,`,
  "     choose that policy, set Session duration to 7 days, then Apply Access.",
  `  5. In a private window, open https://${name}.<your-subdomain>.workers.dev/robots.txt and confirm`,
  "     it asks for an email before showing anything.",
];

export function formatReport(report) {
  const lines = [];
  if (report.mode === "confirm") {
    lines.push(
      `Recorded that Access protects all traffic of the ${report.name} Worker in ${report.worker}.`,
      "Snapshots can now be published into this folder.",
    );
  } else if (report.mode === "setup" && report.accessConfirmed) {
    lines.push(`Worker folder: ${report.worker}`);
    for (const file of report.written) lines.push(`  wrote ${path.relative(report.worker, file)}`);
    for (const file of report.kept) lines.push(`  kept ${path.relative(report.worker, file)}`);
    if (report.snapshots.length)
      lines.push(`Snapshots in this folder: ${report.snapshots.join(", ")}`);
    lines.push("Access is already confirmed for this Worker; publish snapshots into this folder.");
  } else if (report.mode === "setup") {
    lines.push(`Worker folder: ${report.worker}`);
    for (const file of report.written) lines.push(`  wrote ${path.relative(report.worker, file)}`);
    for (const file of report.kept) lines.push(`  kept ${path.relative(report.worker, file)}`);
    if (report.snapshots.length)
      lines.push(`Snapshots in this folder: ${report.snapshots.join(", ")}`);
    lines.push(
      "",
      "Nothing is deployed, and no snapshot can be published into this folder until Access is",
      "confirmed. Deploy the Worker now, while it serves only robots.txt, signed in to the project's",
      "own Cloudflare account:",
      `  ${report.command}`,
      "",
      ...ACCESS_STEPS(report.name),
      "",
      "Run this only after the user reports seeing the Access sign-in page in step 5, never on your",
      "own; it records that confirmation, and then snapshots can be published:",
      `  ${report.confirmCommand}`,
    );
  } else {
    lines.push(
      `Published ${report.path} (${formatBytes(report.bundle.bytes)}) in ${report.worker}`,
      formatBundleReport(report.bundle),
      `Snapshots in this folder: ${report.snapshots.join(", ")}`,
      "",
      "Nothing is deployed. To deploy, signed in to the project's own Cloudflare account:",
      `  ${report.command}`,
      "A deploy uploads every snapshot in this folder, so keep it: deploying a folder without older",
      "snapshots removes them from the Worker.",
      `Link after the deploy: https://${report.name}.<your-subdomain>.workers.dev${report.path}`,
      "(or the same path on the Worker's custom domain)",
      "",
      "Before sending the link, check in the Cloudflare dashboard that Access protects the Worker",
      `(Workers & Pages > ${report.name} > Access shows All traffic) and that each collaborator's email`,
      "is in its Allow policy (Zero Trust > Access controls > Policies). Then open the link in a",
      "private window and confirm it asks for an email.",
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
        worker: { type: "string" },
        prototype: { type: "string" },
        snapshot: { type: "string" },
        name: { type: "string" },
        "account-id": { type: "string" },
        "confirm-access": { type: "boolean" },
        entry: { type: "string" },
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
  const publishing = positionals.length === 1;
  if (
    values.help ||
    !values.worker ||
    positionals.length > 1 ||
    (publishing && (!values.prototype || !values.snapshot)) ||
    (publishing && values["confirm-access"])
  ) {
    console.error(
      [
        "Usage: node publish.mjs --worker <worker-folder> [--name prototypes] [--account-id <id>]",
        "       node publish.mjs --worker <worker-folder> --confirm-access",
        "       node publish.mjs <prototype-folder> --worker <worker-folder> --prototype <name> --snapshot <label>",
        "         [--entry index.html] [--include <folder-or-glob> ...] [--json]",
      ].join("\n"),
    );
    return values.help ? 0 : 2;
  }
  try {
    const report = publish({
      source: positionals[0],
      worker: values.worker,
      prototype: values.prototype,
      snapshot: values.snapshot,
      name: values.name,
      accountId: values["account-id"],
      confirmAccess: values["confirm-access"],
      entry: values.entry,
      include: values.include,
    });
    console.log(values.json ? JSON.stringify(report, null, 2) : formatReport(report));
    return 0;
  } catch (error) {
    console.error(error.message);
    return error instanceof BundleError ? 1 : 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
