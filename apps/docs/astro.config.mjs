import cloudflare from "@astrojs/cloudflare";
import { satteri } from "@astrojs/markdown-satteri";
import fumadocs from "@fumadocs/astro";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { getSiteOrigin } from "./lib/site-origin.mjs";

const moved = {
  "/docs/autonomous-agents": "/docs/agent-teams",
  "/docs/guides/agent-teams": "/docs/agent-teams/setup",
  "/docs/agent-teams/two-agent-team": "/docs/agent-teams/setup",
  "/docs/agent-teams/chief-of-staff": "/docs/agent-teams/steward",
  "/docs/agent-teams/cto": "/docs/agent-teams/steward",
  "/docs/agent-teams/senior-engineer": "/docs/agent-teams/engineer",
  "/docs/agent-teams/junior-engineer": "/docs/agent-teams/engineer",
  "/docs/agent-teams/shared-wiki": "/docs/agent-teams#soulmd-and-memorymd",
  "/docs/agent-teams/project-group-chats":
    "/docs/agent-teams#handoffs-questions-and-status-updates",
  "/docs/hermes": "/docs/agent-teams",
  "/docs/concepts/memory": "/docs/concepts/context-management",
  "/docs/concepts/building-rules": "/docs/concepts/workflows#authority-boundaries",
  "/docs/concepts/utilities": "/docs/skills/using-woostack#command-routing",
  "/docs/skills/woostack-ask": "/docs/skills/using-woostack#command-routing",
  "/docs/skills/woostack-dream": "/docs/concepts/context-management",
};

export default defineConfig({
  // Build-time only: metadata never follows request headers.
  site: getSiteOrigin().origin,
  output: "server",
  trailingSlash: "never",
  build: { format: "file" },
  redirects: Object.fromEntries(
    Object.entries(moved).map(([from, destination]) => [from, { status: 308, destination }]),
  ),
  // Every route sets `prerender`; the Worker only negotiates Markdown. No sessions or Images binding.
  session: false,
  adapter: cloudflare({ imageService: "passthrough", prerenderEnvironment: "node" }),
  // Keep authored quotes and dashes as written, like the Markdown output.
  markdown: { processor: satteri({ features: { smartPunctuation: false } }) },
  integrations: [
    fumadocs({
      components: "./components/mdx.tsx",
      includeProcessedMarkdown: { output: "string" },
    }),
  ],
  server: { port: 3000 },
  vite: { plugins: [tailwindcss()] },
});
