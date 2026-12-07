import defaultMdxComponents from "fumadocs-ui/mdx";
import { DocsBody } from "fumadocs-ui/layouts/docs/page";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps } from "react";

const DefaultImage = defaultMdxComponents.img;

// A thin border keeps screenshots distinct from the page in both site themes.
function Image(props: ComponentProps<typeof DefaultImage>) {
  return <DefaultImage {...props} className={`border border-fd-border ${props.className ?? ""}`} />;
}

// `wrapper` gives the content island its prose styles.
export default {
  ...defaultMdxComponents,
  img: Image,
  wrapper: DocsBody,
} satisfies MDXComponents;
