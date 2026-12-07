import { navigate } from "astro:transitions/client";
import { RootProvider } from "fumadocs-ui/provider/astro";
import type { ReactNode } from "react";
import { DocsSearchDialog } from "./search-dialog";

export interface ProviderProps {
  /** `Astro.url.pathname`, which ends in `.html` while prerendering file-format pages */
  pathname: string;
  /** `Astro.params` */
  params: Record<string, string | undefined>;
  children?: ReactNode;
}

export function Provider({ pathname, params, children }: ProviderProps) {
  return (
    <RootProvider
      pathname={pathname.replace(/(?:\/index)?\.html$/, "") || "/"}
      params={params}
      navigate={navigate}
      search={{ SearchDialog: DocsSearchDialog, options: { type: "static" } }}
    >
      {children}
    </RootProvider>
  );
}
