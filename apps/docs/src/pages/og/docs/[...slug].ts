import type { GetStaticPaths } from "astro";
import { siteImageResponse } from "@/lib/og-image";
import { getPageImage, source } from "@/lib/source";

export const prerender = true;

export const getStaticPaths = (() =>
  source.getPages().map((page) => ({
    params: { slug: getPageImage(page).segments.join("/") },
  }))) satisfies GetStaticPaths;

export const GET = siteImageResponse;
