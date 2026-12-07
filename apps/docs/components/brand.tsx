import type { SVGProps } from "react";

export const wMarkPath = "M1 3h7l4 17 4-13h5l4 13 3-17h7l-7 27h-6l-4-12-4 12H8z";
export const wMarkTransform = "translate(-1 0) scale(.94 1)";

export function WMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor" {...props}>
      <path d={wMarkPath} transform={wMarkTransform} />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="site-brand">
      <WMark />
      <span>WOOSTACK</span>
    </span>
  );
}
