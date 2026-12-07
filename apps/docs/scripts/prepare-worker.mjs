import { mkdirSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

// Astro writes Wrangler discovery for apps/docs. Mirror it at the repository root so Workers
// Builds can run `npx wrangler deploy` and `npx wrangler preview` from there.
const configPath = fileURLToPath(new URL("../dist/server/wrangler.json", import.meta.url));
const deployDirectory = new URL("../../../.wrangler/deploy/", import.meta.url);
mkdirSync(deployDirectory, { recursive: true });
writeFileSync(
  new URL("config.json", deployDirectory),
  `${JSON.stringify({ configPath: relative(fileURLToPath(deployDirectory), configPath) }, null, 2)}\n`,
);
