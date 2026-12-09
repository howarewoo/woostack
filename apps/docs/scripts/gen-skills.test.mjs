import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseFrontmatter, validateSkillAssets } from "./skill-assets.mjs";
import {
  stripTitleHeading,
  rewriteLinks,
  neutralizeTags,
  renderPage,
  navOrder,
  PUBLIC_ORDER,
} from "./gen-skills.mjs";

test("parseFrontmatter extracts name + description and returns the body", () => {
  const raw =
    "---\nname: woostack-whiteboard\ndescription: Plan a feature.\nplugin: preserved-for-site\n---\n\n# woostack-whiteboard\n\nbody";
  const { fm, body } = parseFrontmatter(raw, "woostack-whiteboard");
  assert.equal(fm.name, "woostack-whiteboard");
  assert.equal(fm.description, "Plan a feature.");
  assert.match(body, /# woostack-whiteboard/);
  assert.equal(fm.plugin, "preserved-for-site");
});

test("parseFrontmatter throws when name is missing", () => {
  assert.throws(() => parseFrontmatter("---\ndescription: x\n---\nbody", "f"), /missing 'name'/);
});

test("parseFrontmatter throws when description is missing", () => {
  assert.throws(
    () => parseFrontmatter("---\nname: f\n---\nbody", "f"),
    (error) =>
      error.code === "frontmatter-description-missing" && /description/.test(error.message),
  );
});

test("parseFrontmatter rejects duplicate fields", () => {
  assert.throws(
    () => parseFrontmatter("---\nname: f\nname: g\ndescription: x\n---\nbody", "f"),
    (error) =>
      error.code === "frontmatter-duplicate-field" && /duplicate.*name/.test(error.message),
  );
});

test("parseFrontmatter rejects malformed quoted metadata", () => {
  assert.throws(
    () => parseFrontmatter('---\nname: f\ndescription: "unterminated\n---\nbody', "f"),
    (error) =>
      error.code === "frontmatter-invalid-scalar" && /quoted description/.test(error.message),
  );
});

test("parseFrontmatter accepts only an opening unfenced block", () => {
  assert.throws(
    () => parseFrontmatter("```yaml\n---\nname: f\ndescription: x\n---\n```\n", "f"),
    (error) => error.code === "frontmatter-missing",
  );
});

test("parseFrontmatter strips surrounding YAML quotes (some descriptions are quoted)", () => {
  const raw =
    '---\nname: woostack-execute\ndescription: "Execute task: red→green. Quoted in source."\n---\nb';
  const { fm } = parseFrontmatter(raw, "woostack-execute");
  assert.equal(fm.description, "Execute task: red→green. Quoted in source."); // no leading/trailing "
});

test("parseFrontmatter accepts safe placeholders in plain descriptions", () => {
  const raw =
    "---\nname: woostack-whiteboard\ndescription: Plan the approved project at <project-url>.\n---\nbody";
  const { fm } = parseFrontmatter(raw, "woostack-whiteboard");
  assert.equal(fm.description, "Plan the approved project at <project-url>.");
});

test("parseFrontmatter accepts quoted colon-space descriptions with safe placeholders", () => {
  const raw =
    '---\nname: woostack-whiteboard\ndescription: "Plan source: use <project-url> safely."\n---\nbody';
  const { fm } = parseFrontmatter(raw, "woostack-whiteboard");
  assert.equal(fm.description, "Plan source: use <project-url> safely.");
});

test("parseFrontmatter rejects colon-space in a plain description deterministically", () => {
  const raw = "---\nname: woostack-whiteboard\ndescription: Plan source: use safely.\n---\nbody";
  assert.throws(
    () => parseFrontmatter(raw, "woostack-whiteboard"),
    (error) =>
      error.code === "frontmatter-plain-colon-space" &&
      /description.*colon-space.*plain scalar/i.test(error.message),
  );
});

test('stripTitleHeading removes only the first exact "# <name>" H1', () => {
  const body = "\n# woostack-whiteboard\n\n## Overview\n\n# woostack-whiteboard\n";
  const out = stripTitleHeading(body, "woostack-whiteboard");
  assert.equal((out.match(/^# woostack-whiteboard$/gm) || []).length, 1); // one removed, one stays
  assert.match(out, /## Overview/);
});

test("rewriteLinks maps relative targets to GitHub, leaves absolute and anchors", () => {
  const r = (s) => rewriteLinks(s, "woostack-whiteboard");
  assert.equal(
    r("[wt](references/worktrees.md#base-and-recovery)"),
    "[wt](https://github.com/woostack-labs/woostack/blob/main/skills/woostack-whiteboard/references/worktrees.md#base-and-recovery)",
  );
  assert.equal(
    r("[self](references/github-procedure.md)"),
    "[self](https://github.com/woostack-labs/woostack/blob/main/skills/woostack-whiteboard/references/github-procedure.md)",
  );
  assert.equal(r("[ext](https://example.com)"), "[ext](https://example.com)");
  assert.equal(r("[here](#section)"), "[here](#section)");
});

test("neutralizeTags: block tag -> Callout, prose tag escaped, code-span/fence preserved", () => {
  const block = "<HARD-GATE>\nDo not proceed.\n</HARD-GATE>";
  const out = neutralizeTags(block);
  assert.match(out, /<Callout type="warn" title="Hard gate">/);
  assert.match(out, /<\/Callout>/);
  assert.doesNotMatch(out, /<HARD-GATE>/);

  assert.match(neutralizeTags("a bare <FOO> here"), /a bare &lt;FOO&gt; here/);

  const code = "POST `gh api repos/<repo>/pulls/<PR>/reviews` now";
  assert.equal(neutralizeTags(code), code); // uppercase tag inside inline code preserved

  const attributed = '<FOO scope="feature">**Stop.**</FOO>';
  assert.equal(neutralizeTags(attributed), '&lt;FOO scope="feature"&gt;**Stop.**&lt;/FOO&gt;');

  const attributedGate = [
    '<HARD-GATE name="design-approval"></HARD-GATE>',
    '1. <HARD-GATE name="spec-approval">**Stop.**',
    "Wait for approval.</HARD-GATE>",
  ].join("\n");
  assert.equal(neutralizeTags(attributedGate), "1. **Stop.**\nWait for approval.");

  const fenced = "```\n<PR> stays\n```";
  assert.equal(neutralizeTags(fenced), fenced); // inside fence preserved

  const marker = "<!-- build-gates: design-approval | spec-approval | execution-handoff -->";
  assert.equal(neutralizeTags(marker), "");
});

test("renderPage emits title/description and source links for public phases", () => {
  const fm = { name: "woostack-whiteboard", description: "Plan a feature: end to end." };
  const page = renderPage("woostack-whiteboard", fm, "## Overview\n\nbody");
  assert.match(page, /^---\ntitle: woostack-whiteboard\n/);
  assert.match(page, /description: "Plan a feature: end to end\."/); // JSON-quoted, colon-safe
  assert.match(
    page,
    /\[View source on GitHub\]\(https:\/\/github\.com\/woostack-labs\/woostack\/blob\/main\/skills\/woostack-whiteboard\/SKILL\.md\)/,
  );
});

test("public skill routing preserves the declared order", () => {
  const expectedPublic = [
    "using-woostack",
    "woostack-init",
    "woostack-whiteboard",
    "woostack-orchestrate",
    "woostack-execute",
    "woostack-simplify",
    "woostack-deliver",
    "woostack-visualize",
    "woostack-prototype",
    "woostack-flow-layout",
    "woostack-design-system",
    "tui-design",
    "woostack-debug",
    "woostack-qa",
    "woostack-reflect",
    "woostack-learn",
  ];

  assert.deepEqual(PUBLIC_ORDER, expectedPublic);
  assert.deepEqual(navOrder([...expectedPublic].reverse()), expectedPublic);
});

test("prototype and flow-layout sources render with their own public identities", async () => {
  for (const name of ["woostack-prototype", "woostack-flow-layout"]) {
    const raw = await readFile(
      new URL(`../../../skills/${name}/SKILL.md`, import.meta.url),
      "utf8",
    );
    const { fm, body } = parseFrontmatter(raw, name);
    assert.equal(fm.name, name);
    assert.ok(PUBLIC_ORDER.includes(name));
    const rendered = rewriteLinks(neutralizeTags(stripTitleHeading(body, fm.name)), name);
    const page = renderPage(name, fm, rendered);
    assert.ok(page.startsWith(`---\ntitle: ${name}\n`));
    assert.ok(page.includes(`/skills/${name}/SKILL.md`));
  }
});

// Exercise the actual installed bundle and production parser/generator, not instruction wording.
test("whiteboard validates without sibling skills and renders its public page", async (t) => {
  const name = "woostack-whiteboard";
  const root = await mkdtemp(path.join(tmpdir(), "woostack-whiteboard-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL(`../../../skills/${name}`, import.meta.url), path.join(root, name), {
    recursive: true,
  });

  const skills = await validateSkillAssets(
    root,
    PUBLIC_ORDER.filter((entry) => entry === name),
  );
  assert.equal(skills.length, 1);
  const [{ fm, body }] = skills;
  assert.equal(fm.name, name);
  const rendered = rewriteLinks(neutralizeTags(stripTitleHeading(body, fm.name)), name);
  const page = renderPage(name, fm, rendered);
  assert.ok(page.startsWith(`---\ntitle: ${name}\n`));
  assert.ok(page.includes(`description: ${JSON.stringify(fm.description)}`));
  assert.ok(page.includes(`/skills/${name}/SKILL.md`));
  assert.ok(page.includes(`/skills/${name}/references/trial.md`));
  assert.ok(page.includes(`/skills/${name}/references/github-procedure.md`));
});

test("prototype validates without sibling skills and renders its bundled references", async (t) => {
  const name = "woostack-prototype";
  const root = await mkdtemp(path.join(tmpdir(), "woostack-prototype-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL(`../../../skills/${name}`, import.meta.url), path.join(root, name), {
    recursive: true,
  });

  const skills = await validateSkillAssets(root, [name]);
  assert.equal(skills.length, 1);
  const [{ fm, body }] = skills;
  assert.equal(fm.name, name);
  const rendered = rewriteLinks(neutralizeTags(stripTitleHeading(body, fm.name)), name);
  const page = renderPage(name, fm, rendered);
  assert.ok(page.startsWith(`---\ntitle: ${name}\n`));
  for (const reference of ["prototype-quality.md", "brand-foundations.md", "review-page.md"]) {
    assert.ok(page.includes(`/skills/${name}/references/${reference}`));
  }
});

test("learn validates without sibling skills and renders its public page", async (t) => {
  const name = "woostack-learn";
  assert.ok(PUBLIC_ORDER.includes(name));
  const root = await mkdtemp(path.join(tmpdir(), "woostack-learn-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL(`../../../skills/${name}`, import.meta.url), path.join(root, name), {
    recursive: true,
  });

  const skills = await validateSkillAssets(root, [name]);
  assert.equal(skills.length, 1);
  const [{ fm, body }] = skills;
  assert.equal(fm.name, name);
  const rendered = rewriteLinks(neutralizeTags(stripTitleHeading(body, fm.name)), name);
  const page = renderPage(name, fm, rendered);
  assert.ok(page.startsWith(`---\ntitle: ${name}\n`));
  assert.ok(page.includes(`description: ${JSON.stringify(fm.description)}`));
  assert.ok(page.includes(`/skills/${name}/SKILL.md`));
  assert.doesNotMatch(page, /^# woostack-learn$/m);
});
