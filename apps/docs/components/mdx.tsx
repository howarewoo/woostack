import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps } from "react";

const DefaultImage = defaultMdxComponents.img;

// A thin border keeps screenshots distinct from the page in both site themes.
function Image(props: ComponentProps<typeof DefaultImage>) {
  return <DefaultImage {...props} className={`border border-fd-border ${props.className ?? ""}`} />;
}

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    img: Image,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
