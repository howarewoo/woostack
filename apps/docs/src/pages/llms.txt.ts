import { llms } from "fumadocs-core/source";
import { source } from "@/lib/source";

export const prerender = true;

export async function GET() {
  return new Response(await llms(source).index());
}
