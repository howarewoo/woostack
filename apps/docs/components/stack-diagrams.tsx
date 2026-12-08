import { Diagram, Group, Label, Node } from "./diagram";

// Callers supply a page-unique id so SVG markers and accessible names never collide.
export function StackRuntimeDiagram({ id }: { id: string }) {
  return (
    <Diagram
      id={id}
      title="One account, one Worker per app"
      height={670}
      description="The browser visits example.com for the public site or app.example.com for the SaaS application. Each app is its own Worker in the project's own Cloudflare account. The example.com Custom Domain serves the landing Worker's Astro HTML and files. The app.example.com Custom Domain serves the app Worker's React and TanStack Router shell and assets. A zone route sends app.example.com/api/* to the API Worker, where Hono, oRPC, and Zod run on the app's origin. The API uses Drizzle and pg through Hyperdrive to reach external Neon PostgreSQL. Optional extra Workers, such as a Cher Ami feedback board on feedback.example.com, live in the same account. The app browser uses managed Neon Auth for sign-in and sessions."
      caption="Solid arrows show request and data flow; the dashed arrow shows sign-in. The API route takes precedence over the app's Custom Domain, so the app and API share one origin. The API verifies sessions and authorization; the browser never connects directly to the database."
    >
      <Group y={246} height={274} title="Project account" />
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        markerEnd={`url(#${id}-arrow)`}
      >
        <path d="M 260 92 V 114 H 158 V 150" />
        <path d="M 300 92 V 114 H 562 V 150" />
        <path d="M 662 150 V 92" strokeDasharray="5 4" markerStart={`url(#${id}-arrow)`} />
        <path d="M 200 216 V 300" />
        <path d="M 540 216 V 256 H 380 V 300" />
        <path d="M 640 216 V 300" />
        <path d="M 612 382 V 420" />
        <path d="M 612 486 V 584" />
      </g>
      <Label x={701} y={126}>
        sign-in
      </Label>
      <Label x={448} y={260}>
        app pages
      </Label>
      <Label x={692} y={262}>
        /api/* route
      </Label>
      <Label x={640} y={406}>
        SQL
      </Label>
      <Label x={612} y={540}>
        pooled SQL
      </Label>
      <Node x={150} y={26} width={220} title="Browser" lines={["Visitors and SaaS users"]} />
      <Node
        x={500}
        y={26}
        width={212}
        title="Managed Neon Auth"
        lines={["External authentication"]}
      />
      <Node x={48} y={150} width={220} title="example.com" lines={["Landing pages + blog"]} />
      <Node
        x={480}
        y={150}
        width={232}
        title="app.example.com"
        lines={["SaaS screens + API calls"]}
      />
      <Node
        x={48}
        y={300}
        width={220}
        height={82}
        title="Landing Worker"
        lines={["Astro static files", "Custom Domain"]}
        accent
      />
      <Node
        x={280}
        y={300}
        height={82}
        title="App Worker"
        lines={["React SPA files", "Custom Domain"]}
        accent
      />
      <Node
        x={512}
        y={300}
        height={82}
        title="API Worker"
        lines={["Hono + oRPC + Zod", "Drizzle ORM + pg"]}
        accent
      />
      <Node
        x={48}
        y={420}
        width={220}
        height={82}
        title="Optional extra Workers"
        lines={["Such as a feedback board", "feedback.example.com"]}
      />
      <Node x={512} y={420} title="Hyperdrive" lines={["Connection pooling"]} />
      <Node x={512} y={584} title="Neon PostgreSQL" lines={["External database"]} />
    </Diagram>
  );
}

export function StackDeliveryDiagram({ id }: { id: string }) {
  return (
    <Diagram
      id={id}
      title="Source apps to separate Workers"
      height={580}
      description="Three separate pnpm workspace apps, each with its own Wrangler configuration, feed one GitHub Actions release workflow: apps/site contains Astro pages and blog content; apps/app contains React, Vite, TanStack Router, Query, and the oRPC client; apps/api contains Hono and its routes. GitHub Actions checks, builds, and verifies every app. Wrangler then deploys each one, with an API token scoped to the project's account, to its own Worker: the landing Worker on example.com, the app Worker on app.example.com, and the API Worker on the app.example.com/api/* route. Both frontends are built for their hostname's root path."
      caption="One workflow deploys every Worker; each Worker rolls back on its own. Shared UI packages are optional. Preview Workers use their own hostnames, bindings, and data. Drizzle Kit migrations are a separate release step."
    >
      <Group y={20} height={144} title="pnpm workspace sources" />
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        markerEnd={`url(#${id}-arrow)`}
      >
        <path d="M 148 142 V 190 H 296 V 228" />
        <path d="M 380 142 V 228" />
        <path d="M 612 142 V 190 H 464 V 228" />
        <path d="M 380 296 V 350" />
        <path d="M 330 416 V 450 H 148 V 490" />
        <path d="M 380 416 V 490" />
        <path d="M 430 416 V 450 H 612 V 490" />
      </g>
      <Node x={48} y={76} title="apps/site" lines={["Astro public site"]} />
      <Node x={280} y={76} title="apps/app" lines={["React + TanStack Router"]} />
      <Node x={512} y={76} title="apps/api" lines={["Hono + oRPC"]} />
      <Node
        x={238}
        y={228}
        width={284}
        height={68}
        title="GitHub Actions"
        lines={["Check · build · verify · deploy"]}
        accent
      />
      <Node x={250} y={350} width={260} title="Wrangler" lines={["Token scoped to this account"]} />
      <Node x={48} y={490} title="Landing Worker" lines={["example.com"]} accent />
      <Node x={280} y={490} title="App Worker" lines={["app.example.com"]} accent />
      <Node x={512} y={490} title="API Worker" lines={["app.example.com/api/*"]} accent />
    </Diagram>
  );
}
