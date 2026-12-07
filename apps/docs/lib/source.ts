import { getCollection } from "astro:content";
import { toFumadocsSource } from "@fumadocs/astro/source";
import { loader } from "fumadocs-core/source";
import { docsContentRoute, docsImageRoute, docsRoute } from "./shared";

export const source = loader({
  baseUrl: docsRoute,
  source: toFumadocsSource(await getCollection("docs"), await getCollection("meta")),
});

type Page = (typeof source)["$inferPage"];

export function getPageImage(page: Page) {
  const segments = [...page.slugs, "woostack.png"];

  return {
    segments,
    url: `${docsImageRoute}/${segments.join("/")}`,
  };
}

export function getPageMarkdownUrl(page: Page) {
  const segments = [...page.slugs, "content.md"];

  return {
    segments,
    url: `${docsContentRoute}/${segments.join("/")}`,
  };
}

export async function getLLMText(page: Page) {
  const processed = await page.data.getText("processed");

  return `# ${page.data.title} (${page.url})

${processed}`;
}

export async function getMarkdownResponse(page: Page) {
  return new Response(await getLLMText(page), { headers: { "Content-Type": "text/markdown" } });
}
