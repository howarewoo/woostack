import sharp from "sharp";
import { wMarkPath, wMarkTransform } from "@/components/brand";

// One 1200×630 social image for the site and every docs page, rendered at build time.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <rect width="1200" height="630" fill="#365BE8"/>
  <rect x="150" y="75" width="900" height="480" stroke="#849BFF"/>
  <path d="M300 75v480M450 75v480M600 75v480M750 75v480M900 75v480M150 155h900M150 235h900M150 315h900M150 395h900M150 475h900" stroke="#849BFF" stroke-opacity="0.33"/>
  <path d="M140 75h20M150 65v20M1040 75h20M1050 65v20M140 555h20M150 545v20M1040 555h20M1050 545v20" stroke="#C9D5FF" stroke-width="2"/>
  <svg x="376" y="91" width="448" height="448" viewBox="0 0 32 32" fill="#F4F6FA">
    <path d="${wMarkPath}" transform="${wMarkTransform}"/>
  </svg>
</svg>`;

let image: Promise<Buffer> | undefined;

export async function siteImageResponse() {
  image ??= sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(new Uint8Array(await image), { headers: { "Content-Type": "image/png" } });
}
