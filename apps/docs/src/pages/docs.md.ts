import { getMarkdownResponse, source } from "@/lib/source";

export const prerender = true;

export const GET = () => getMarkdownResponse(source.getPage([])!);
