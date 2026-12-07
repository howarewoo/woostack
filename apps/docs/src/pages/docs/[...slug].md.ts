import type { APIRoute, GetStaticPaths } from "astro";
import { getMarkdownResponse, source } from "@/lib/source";

export const prerender = true;

// `/docs/<page>.md` is static; `/docs.md` comes from the index page.
export const getStaticPaths = (() =>
  source
    .getPages()
    .filter((page) => page.slugs.length > 0)
    .map((page) => ({
      params: { slug: page.slugs.join("/") },
      props: { page },
    }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => getMarkdownResponse(props.page);
