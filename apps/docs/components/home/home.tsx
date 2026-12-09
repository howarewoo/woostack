import { HomeLayout } from "fumadocs-ui/layouts/home";
import { baseOptions } from "@/lib/layout.shared";
import { Provider, type ProviderProps } from "../provider";
import { HomePage } from "./home-page";

/** The React island of the home page. */
export function Home(props: ProviderProps) {
  return (
    <Provider {...props}>
      <HomeLayout
        {...baseOptions()}
        className="home-shell"
        links={[
          { text: "Documentation", url: "/docs" },
          { text: "Workflow", url: "/#workflow", active: "none" },
          { text: "GitHub", url: "https://github.com/woostack-labs/woostack", external: true },
        ]}
        githubUrl={undefined}
      >
        <HomePage />
      </HomeLayout>
    </Provider>
  );
}
