# AGENTS.md (docs site)

The root [AGENTS.md](../../AGENTS.md) takes precedence.

- For user-facing documentation, follow the shared
  [documentation guidance](../../shared/references/documentation.md).
- Keep the site's existing page roles: `getting-started.mdx` is a tutorial; task guides are how-to
  guides; configuration, harnesses, generated skills, and utilities are reference; other concept
  pages are explanation. Index pages provide navigation.
- Use sentence-case headings. Avoid em dashes and en dashes in authored prose; `—` may mark an
  empty table cell.
- `content/docs/skills/` is generated and gitignored. Edit `../../skills/*/SKILL.md`, and update
  affected authored guides when behavior changes.
- Use the root [validation policy](../../AGENTS.md#validation).
- The site is Astro with Fumadocs (`@fumadocs/astro`): pages in `src/pages/` are prerendered,
  their React islands live in `components/`, and `src/worker.ts` only negotiates Markdown.
  Fumadocs and Astro APIs change between versions; check the installed packages and current
  docs, such as https://fumadocs.dev/docs/astro/manual-installation, before changing them.
