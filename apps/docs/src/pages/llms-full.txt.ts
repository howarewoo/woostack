import { getLLMText, source } from "@/lib/source";

export const prerender = true;

export async function GET() {
  const scanned = await Promise.all(source.getPages().map(getLLMText));

  return new Response(scanned.join("\n\n"));
}
