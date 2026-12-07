import { handle } from "@astrojs/cloudflare/handler";
import { isMarkdownPreferred, rewritePath } from "fumadocs-core/negotiation";
import { docsContentRoute, docsRoute } from "@/lib/shared";

interface Env {
  ASSETS: { fetch(input: Request | URL): Promise<Response> };
}

const { rewrite } = rewritePath(`${docsRoute}{/*path}`, `${docsContentRoute}{/*path}/content.md`);

// Docs pages, their Markdown, and redirects are static assets. `wrangler.jsonc` routes docs
// requests here first only so `Accept: text/markdown` can select a page's Markdown.
export default {
  async fetch(request: Request, env: Env, context: Parameters<typeof handle>[2]) {
    const { pathname } = new URL(request.url);
    const markdown =
      !pathname.endsWith(".md") &&
      !pathname.endsWith("/") &&
      isMarkdownPreferred(request) &&
      rewrite(pathname);
    if (markdown) {
      const response = await env.ASSETS.fetch(new URL(markdown, request.url));
      if (response.ok) return response;
    }
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;
    // Astro serves the prerendered 404 page.
    return handle(request, env, context);
  },
};
