import type { APIRoute, GetStaticPaths } from "astro";
import { getMarkdownResponse, getPageMarkdownUrl, source } from "@/lib/source";

export const prerender = true;

export const getStaticPaths = (() =>
  source.getPages().map((page) => ({
    params: { slug: getPageMarkdownUrl(page).segments.join("/") },
    props: { page },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => getMarkdownResponse(props.page);
