import { createFromSource } from "fumadocs-core/search/server";
import { source } from "@/lib/source";

export const prerender = true;

// Exported once at build time and searched in the browser.
const server = createFromSource(source, {
  // https://docs.orama.com/docs/orama-js/supported-languages
  language: "english",
});

export const GET = () => server.staticGET();
