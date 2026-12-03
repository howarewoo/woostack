# Adaptation and creation

Use repository-owned placement and dependencies under the bundled
[patterns](patterns.md). No other skill invocation, Git operation,
Woostack configuration, hosted registry or Git Stacks installation is necessary.

This skill ships no starter tree, component source, or frozen inventory. A catalog is never
copied or generated from embedded assets: its source is created in the target repository from
inspection, compatible reuse, and current upstream Base UI sourcing. Reusing or reproducing the
catalog of a previous target as a substitute scaffold is prohibited; prior summaries or
transcripts are not component inputs.

## Agree the coverage

Apply [compatibility](compatibility.md) before deciding anything. Settle the material creation
choices: the catalog unit and repository-native placement, which components, groups and states
the catalog covers, and the styling baseline when no design rules exist. Derive a focused
coverage proposal from the repository's actual UI usage and ordinary component needs when the
requester does not already fix the set; repository evidence can supply the proposal but never
counts as requester agreement to narrowing. Honor an explicit full-coverage request: a focused
subset needs requester resolution first, never silent substitution.

Before any implementation mutation (directory or file creation, source edits, installation, or
generation), disclose the declared coverage user-visibly: the inventory or an unambiguous
coverage set, whether it is focused or exhaustive, and material exclusions. Name focused sets as
focused and never present them as exhaustive upstream coverage; distinguish full current
upstream from a focused set. Ask one focused scope question only when the request and the
evidence leave a material choice unresolved. When scope is determined, disclose it and proceed
within authorization. There is no mandatory questionnaire, no deferred
repository-answerable question, no approval phase, and no requirement to mirror full upstream
documentation coverage in one pass.

Record the declared coverage in a coverage record the target owns — for example the catalog README
or a credentials-free coverage notes file in the catalog unit — with, per entry: identifier,
import path or owner, specimen location, source provenance (URL and revision/date of the current
upstream item, or the reused project control), and `coverage: upstream | extension | gap`.
Extensions are separate from upstream entries and are never counted as missing upstream
coverage. Keep the declared scope, the record, its gaps, and final completion claims aligned:
do not silently shrink declared scope and do not edit the record so omitted requirements
disappear. Blocked requirements stay recorded as gaps or incomplete, and material narrowing
after disclosure goes back to the requester. The target may
edit this record and the catalog source later without this skill.

## Inspect, reuse, and choose placement

1. Inspect actual imports, props, composition, style setup and dependencies. Reuse an existing
   catalog within the authorized maintenance scope; ordinary invocation remains read-only. For a
   new catalog, prefer Storybook when its framework/build integration supports the required UI.
   Use a simpler repository-native surface when Storybook is unsupported or requires more
   integration than the declared coverage needs, and explain that choice. A tooling preference
   never authorizes replacing an existing catalog.
2. Before any directory creation, write, or generator invocation, apply the bundled
   [initial-scaffold target admission](scaffold.md)
   to the intended physical target and parent, including symlink, ownership and collision safety;
   its workspace-preservation boundary covers existing-repository destinations. This
   matters equally for isolated catalogs. Reading the guidance invokes neither another skill nor
   publication.

## Source from current upstream

3. For each newly needed control or example, source from the current upstream
   [Base UI documentation](https://base-ui.com/react/overview/quick-start) at creation time and
   adapt its component example. Style it with plain CSS (CSS modules or the target's stylesheet
   convention) that reads the target's tokens. Never source from a pinned/cached copy, a
   checked-in mirror, a Woostack checkout, Git Stacks, or source embedded in this skill, nor run
   generator initialization over custom setup or use overwrite flags on existing UI. A target
   already on shadcn/ui or Tailwind keeps them: reuse its compatible controls and do not migrate
   them; only newly needed controls follow this default.
4. Adapt sourced examples to the target's real public APIs, including state and composition
   differences; describe project adaptations as owned catalog callers, not upstream defaults.
   Record provenance in the coverage record. Sourced upstream items keep their upstream license
   terms: preserve the applicable copyright/permission notices at ingestion — a catalog-level
   notice entry or per-file header, whichever the target's convention dictates — and list
   it in the coverage record; a provenance URL or revision is not a license notice. Maintenance
   additions travel with the same notice preservation. Sourcing may need docs and package-registry
   network access during creation; the finished catalog must run without that access, Woostack,
   or Git Stacks.
5. New and repaired styles use only the target's tokens, never raw colors, spacing, font sizes,
   line heights, radii, shadows or z-indexes. When the target keeps tokens in a JSON source (for
   example the W3C Design Tokens format) that a build turns into CSS variables, a TypeScript
   export or a native theme, use those generated outputs, such as `var(--space-2)` in CSS. The
   generated files are build output: never edit them, and never add a token to the JSON source
   on the catalog's behalf. When the target has no token source, use its existing convention
   (CSS custom properties, a theme object or another established form). Never migrate a
   target's tokens to JSON, add a token build, or change token values without an explicit
   request. When a needed token is missing, record it as a gap in the coverage record rather
   than inventing a raw value. Do not add a token lint rule or its dependencies unless the
   requester asks.

## Build only the necessary catalog layer

6. Use the selected tool's navigation, search, links and preview controls instead of building
   a custom catalog shell. For Storybook, use its supported
   [configuration](https://storybook.js.org/docs/configure), repository-owned stories, and only
   the required providers and addons. Import real public components; reuse existing specimens as
   story fixtures rather than copying their implementation. Remove unrelated starter demos.
   Do not add a custom generator, wrapper framework, or redundant component registry.
7. Apply project tokens, typography, themes, focus and motion to specimens through real stylesheets
   and providers. Keep Storybook's manager UI native; it need not imitate the product. Necessary
   custom chrome follows [compatibility](compatibility.md). Without project rules, retain a
   neutral Base UI baseline with plain CSS. Stories are executable specimens, not a separate
   documentation project: do not add Autodocs, MDX usage manuals, source/code panels, or copy controls. Cover
   meaningful variants and states, not every possible prop combination; preserve declared coverage.
8. Materialize selected dependency versions and the target package manager's lockfile under
   [dependency resolution, ownership and integrity](patterns.md#6-dependencies-resolution-ownership-and-integrity).
   An isolated catalog unit's own manifest owns React and UI runtime dependencies, not the
   product manifest. Follow the
   [framework boundary](compatibility.md#choose-the-smallest-supported-integration); tooling
   support is not permission to change the product's framework or component APIs. Chromatic,
   hosted visual testing and MCP are optional, not prerequisites for a local or static catalog;
   do not configure external services without a request.
9. Record the target's native development, build and verification commands (adapt names only
   where native conventions require it), then exercise the actual resulting commands. Explain
   ownership: the target edits catalog source without Woostack, Git Stacks, or remote component
   documentation at runtime. Complete and verify every required live specimen/state and the real
   navigation/interaction surface under [verification](verification.md). Source extraction is
   not completion; do not replace missing imports with mocks, disabled examples, generic
   placeholders or no-op fallbacks.

## Scoped updates are not regeneration

For an explicit add, repair or update, compare the requested surface, current owned source and
the target's coverage record before editing. Source any newly needed items from the current
upstream at that time. Use a focused patch at the existing owner, not whole-tree replacement.
Preserve custom specimen content, stable links and design rules. Report a conflict rather than
changing an incompatible shared API, silently rebranding tokens or overwriting edited
components. Refreshing provenance or coverage entries does not imply regenerating the rest of
the catalog.

For an explicitly requested tooling migration, port existing specimens and preserve their states,
coverage, provenance, notices and stable links (or redirects). Verify the replacement before
removing the superseded shell and shell-only checks; do not leave two catalogs as the completed
outcome. Component implementations, tokens and product UI are not migration targets.
