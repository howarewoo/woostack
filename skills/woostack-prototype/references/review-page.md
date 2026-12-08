# Review page

Read when building a multi-variant prototype, or a single prototype whose states, themes, or sizes
the reviewer needs to switch between. The review page is harness chrome around the prototype: it is
not part of any variant's design, a production component, or a reason to touch the target project.
Keep the review page, its variants, and checkpoints in the task-owned artifact workspace.

## What the reviewer sees

The default review page has three parts:

- **A control sidebar** on the left with labeled sections. **Direction** switches between variants.
  **Fire** triggers each state or event that matters for the surface. **Page** switches context, such
  as a main screen and a subpage. **Theme** switches light and dark, and **Motion** switches full and
  reduced motion. Every button shows its keyboard shortcut, and the current choice in each section
  has `aria-pressed="true"`.
- **The same variant in two viewports side by side**: a 390 × 844 phone frame and a 1280 × 800
  desktop frame scaled to fit, with the scale in its caption, such as "Desktop, 1280 × 800 at 62%".
  Each frame is an `<iframe>` of one standalone page, and the sidebar drives both through
  `postMessage`, so every control applies to both frames at once.
- **A standalone `app.html`**, the page inside the frames, which also works on its own at any size.
  It accepts the same keyboard shortcuts and takes URL parameters for every setting, such as
  `app.html?v=card&theme=dark&page=detail&motion=reduce&fire=error`, so captures can be repeated.

## Stage one variant at a time

Show one variant at a time, inside the realistic surroundings it would live in: a toast over the page
it interrupts, a card among its siblings, a control inside its form, a screen inside its navigation.
Keep those surroundings and the synthetic data identical across variants so only the decision under
comparison changes. Never show different variants side by side as thumbnails; scale, density, motion,
and reading order stop being comparable at that size. Showing the same variant at two sizes side by
side is allowed and is the default.

The frames are for comparing breakpoints and states quickly. The standalone page at full size remains
the place to check scale, density, and motion exactly. When a size, theme, or motion setting matters to
the decision, review every variant under it rather than splitting conditions between variants.

## Adapt the sidebar

Include only the sections that apply to the prototype, so every control does something useful.

| Section | Include when | Contents |
| --- | --- | --- |
| Direction | There are two or more variants | One button per variant, in a fixed order, with its descriptive name and a short note |
| Fire | The surface has states or events worth triggering | The states that matter for this surface, such as success, error, loading then resolved, undo, long copy, a stack, and clear |
| Page | The variant appears in more than one context | One button per context, such as the main screen and a subpage |
| Theme | The project has more than one theme | One button per theme |
| Motion | At least one variant has entrance or state motion | Full and Reduced, plus Replay while the current variant has motion |

A single prototype without variants can use the same page without the Direction section.

## Choose the viewports

Default to a 390 × 844 phone frame at full size and a 1280 × 800 desktop frame scaled to the
remaining width. Use other sizes when the project targets them: add a tablet frame, or show a
desktop-only tool in one frame. A frame that is scaled always shows its scale in the caption; a
frame at 100% shows only its size. Never scale the phone frame down to make room.

## Small screens

A window narrower than the phone frame plus the sidebar, 638 px with the defaults, can't show the
review page, so the page switches to a small-screen view. It is what a person sees when opening the
review page or a [published snapshot](../SKILL.md#publish) link on a phone:

- The narrowest frame, normally the phone, fills the screen with no device border, scale, or caption,
  so the app runs at the screen's real size. The other frames are hidden and still follow every
  control.
- The sidebar moves behind a **Menu** button fixed in the bottom-right corner, shown only once the
  page's scripts run. It opens the same
  sections, Direction, Fire, Page, Theme, and Motion, as a panel over the app, and its label changes
  to **Close**. Choosing a control applies it and closes the panel so the result is visible; Escape
  or the button also closes it, and focus returns to the button.
- At the breakpoint and above, the page is the normal review page.

## Keep the chrome neutral

The sidebar, stage, captions, and frame borders use fixed neutral colors, the system font, and reset
controls, never the project's tokens or component styles, so they always read as harness chrome
instead of competing with the designs. Only `app.html` uses the project's look.

## Behavior contract

| Behavior | Contract |
| --- | --- |
| Broadcast | Every sidebar control and every shortcut, including one pressed while focus is inside a frame, applies to every frame. A frame sends its commands to the review page, which sends them to all frames. Navigation inside the prototype that changes the page goes through the same path. |
| Swap | Selecting a variant shows it instantly, with no transition between variants, so rapid back-and-forth comparison stays direct. |
| Fire | A fired state renders into every variant, so switching variants keeps the same state on screen. |
| Keyboard | `1` to `N` select a variant. `←` and `→` step to the previous or next variant, wrapping at either end. Fire states use one letter each. `P` steps through pages, `D` through themes, and `M` switches reduced motion. Keep the keys the same on the review page and the standalone page. |
| Replay | Show Replay and accept the `R` shortcut only while the current variant has motion worth re-triggering. Replay restarts the current variant's motion without changing the selection. |
| Ignored keys | Shortcuts do nothing while focus is in an input, textarea, select, or editable content, while Alt, Control, or Meta is held, or when the prototype already handled the key. |
| URL | Both pages keep `v`, `theme`, `page`, and `motion` in the address without adding history entries; the standalone page keeps other parameters too. `v` holds the variant's id, and a missing or invalid value falls back to the first variant, the system theme, the first page, and the system motion preference. `fire` on the standalone page fires one or more comma-separated states on load. |
| Scale | The desktop frame scales to the width left after the sidebar and the phone frame, recomputes on resize, and shows the current percentage in its caption. |
| Frame load | When a frame finishes loading, the review page sends it the current settings, so a frame that can't read them from its address, such as one inside a published snapshot, still matches. |
| Small screens | Below the breakpoint, the narrowest frame fills the screen and the sidebar opens from the Menu button, as in [Small screens](#small-screens). |
| Semantics | Controls are real buttons with a visible focus ring, and the current choice has `aria-pressed="true"`. Frames have titles naming their viewport. |

Keep variant order fixed within a set so the number keys keep their meaning, and keep variant ids
stable so links do too. A riff is a new set in its own checkpoint, not a reordering of the previous
set. A link alone does not record approval; approval names the exact set snapshot and variant.

## Reference wiring

Adapt this sketch; it needs no build step or dependency and works from `file://` or any static
server. It has three files in one folder:

- `proto.js` holds the configuration both pages share: title, variants, fire states, pages, themes,
  and viewports. Mark each variant that has motion with `motion: true`; the Motion section, Replay,
  and the `M` and `R` shortcuts follow those marks. Below the configuration are the shared state,
  URL, and shortcut helpers; keep those as they are.
- `app.html` is the prototype. Mark each variant's top-level container with `data-proto-variant`
  holding its id and each context with `data-proto-page`. The `proto` prefix keeps harness attributes
  apart from component attributes such as `data-variant`, which many component libraries already
  render. Replace the demo markup, styles, and `fire` function with the prototype's own; keep the
  harness receiver. Write motion styles under `:root[data-motion="full"]` so the Motion control and
  the system preference both reduce it, and give motion only to the variants marked `motion: true`.
  Script-driven motion can restart on the `variant:replay` event, and prototype code can call
  `window.proto.command({ set: { page: "detail" } })` to change a setting in every frame.
- `index.html` is the review page. It builds the sidebar and frames from the configuration and needs
  no changes.

`postMessage` uses `"*"` as the target origin because pages opened from `file://` have an opaque
origin. Each side accepts only messages from the window it expects: the frame from its parent, and
the review page from its own frames.

`proto.js`:

```js
// Shared by index.html and app.html. Edit the config; keep the order fixed so URLs and keys keep their meaning.
window.PROTO = {
  title: "Order status notice",
  // motion: true marks a variant with entrance or state motion worth replaying.
  variants: [
    { id: "quiet", name: "Quiet", note: "Inline line under the header" },
    { id: "card", name: "Card", note: "Floating card, bottom left", motion: true },
    { id: "chip", name: "Chip", note: "Compact chip, top right", motion: true },
  ],
  // States worth firing for this surface. Omit the list to drop the Fire section.
  fires: [
    { id: "success", label: "Success", key: "s" },
    { id: "error", label: "Error with Retry", key: "e" },
    { id: "loading", label: "Loading, then saved", key: "l" },
    { id: "long", label: "Long copy", key: "w" },
    { id: "clear", label: "Clear all", key: "c" },
  ],
  pages: [
    { id: "list", label: "Orders" },
    { id: "detail", label: "Order detail" },
  ], // One page or none drops the Page section.
  themes: ["light", "dark"], // One theme drops the Theme section.
  viewports: [
    { id: "phone", label: "Phone", width: 390, height: 844 },
    { id: "desktop", label: "Desktop", width: 1280, height: 800, fit: true },
  ],
};

// Harness helpers below: state, URL parameters and shortcuts shared by both pages.
(() => {
  const P = window.PROTO;
  const ids = (list) => (list ?? []).map((item) => item.id ?? item);
  const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
  // Motion and Replay follow the variants marked motion: true.
  P.hasMotion = (id) => Boolean(P.variants.find((variant) => variant.id === id)?.motion);
  P.anyMotion = P.variants.some((variant) => variant.motion);

  P.readState = (search) => {
    const params = new URLSearchParams(search);
    const prefersDark = matchMedia("(prefers-color-scheme: dark)").matches;
    const prefersReduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const themes = P.themes ?? [];
    return {
      v: pick(params.get("v"), ids(P.variants), ids(P.variants)[0]),
      theme: pick(params.get("theme"), themes, prefersDark && themes.includes("dark") ? "dark" : themes[0]),
      page: pick(params.get("page"), ids(P.pages), ids(P.pages)[0]),
      motion: pick(params.get("motion"), ["full", "reduce"], prefersReduce ? "reduce" : "full"),
    };
  };

  P.query = (state) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(state)) if (value) params.set(key, value);
    return `?${params}`;
  };

  const cycle = (list, current, step) => list[(list.indexOf(current) + step + list.length) % list.length];
  const editable = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

  // Map a keydown to a command ({ set }, { fire } or { replay }), or null to leave the key alone.
  P.command = (event, state) => {
    if (event.defaultPrevented || event.isComposing) return null;
    if (event.altKey || event.ctrlKey || event.metaKey) return null;
    if (event.target instanceof Element && event.target.closest(editable)) return null;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const variants = ids(P.variants);
    if (/^[1-9]$/.test(key) && Number(key) <= variants.length) return { set: { v: variants[Number(key) - 1] } };
    if (key === "ArrowRight" && variants.length > 1) return { set: { v: cycle(variants, state.v, 1) } };
    if (key === "ArrowLeft" && variants.length > 1) return { set: { v: cycle(variants, state.v, -1) } };
    const fire = (P.fires ?? []).find((item) => item.key === key);
    if (fire) return { fire: fire.id };
    if (key === "p" && ids(P.pages).length > 1) return { set: { page: cycle(ids(P.pages), state.page, 1) } };
    if (key === "d" && (P.themes ?? []).length > 1) return { set: { theme: cycle(P.themes, state.theme, 1) } };
    if (key === "m" && P.anyMotion) return { set: { motion: state.motion === "reduce" ? "full" : "reduce" } };
    if (key === "r" && P.hasMotion(state.v)) return { replay: true };
    return null;
  };
})();
```

`app.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Order status notice: prototype</title>
  <style>
    /* Prototype styles: use the project's tokens and components here. */
    :root { --bg: #f6f6f4; --surface: #fff; --text: #1b1c1e; --muted: #64666b; --line: #e2e2de;
      --ok: #1f7a4d; --bad: #b3261e; color-scheme: light; }
    :root[data-theme="dark"] { --bg: #151618; --surface: #1f2023; --text: #ececee; --muted: #9c9ea4;
      --line: #313236; --ok: #5fc48d; --bad: #f2867f; color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; background: var(--bg); color: var(--text);
      font: 15px/1.45 system-ui, sans-serif; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 14px 20px;
      border-bottom: 1px solid var(--line); background: var(--surface); }
    h1 { margin: 0; font-size: 18px; }
    main { max-width: 880px; margin: 0 auto; padding: 20px; }
    ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px;
      background: var(--surface); }
    li { display: flex; justify-content: space-between; gap: 12px; padding: 12px 16px; }
    li + li { border-top: 1px solid var(--line); }
    small { color: var(--muted); }
    a { color: inherit; }
    .notices { position: fixed; z-index: 10; display: grid; gap: 8px; pointer-events: none; }
    .notice { pointer-events: auto; display: flex; gap: 10px; align-items: baseline; padding: 10px 14px;
      border: 1px solid var(--line); background: var(--surface); }
    .notice[data-tone="ok"] b { color: var(--ok); }
    .notice[data-tone="bad"] b { color: var(--bad); }
    .notice button { margin-left: auto; font: inherit; }
    .quiet { position: static; margin: 0 0 12px; }
    .quiet .notice { border-radius: 8px; }
    .card { left: 16px; right: 16px; bottom: max(16px, env(safe-area-inset-bottom)); max-width: 380px; }
    .card .notice { flex-direction: column; border-radius: 12px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.16); }
    .card .notice button { margin-left: 0; }
    .chip { top: 64px; right: 12px; max-width: min(320px, calc(100vw - 24px)); }
    .chip .notice { padding: 6px 12px; border-radius: 16px; font-size: 13px; }
    /* Harness: hidden variants and pages stay hidden whatever their display. */
    [data-proto-variant][hidden], [data-proto-page][hidden] { display: none !important; }
    /* Only the variants marked motion in proto.js animate, and only at full motion. */
    :root[data-motion="full"] :is(.card, .chip) .notice { animation: rise 220ms ease-out; }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
  </style>
  <script src="proto.js"></script>
</head>
<body>
  <!-- Synthetic data, identical for every variant. -->
  <header><h1>Orders</h1><small>Synthetic demo</small></header>
  <main>
    <div class="notices quiet" data-proto-variant="quiet" role="status"></div>
    <section data-proto-page="list">
      <ul>
        <li><a href="#" data-goto="detail">Order 1042, 3 items</a><small>Shipped</small></li>
        <li><span>Order 1041, 1 item</span><small>Processing</small></li>
        <li><span>Order 1040, 5 items</span><small>Delivered</small></li>
      </ul>
    </section>
    <section data-proto-page="detail" hidden>
      <p><a href="#" data-goto="list">Back to orders</a></p>
      <h2>Order 1042</h2>
      <p>3 items, shipped Nov 28 to 12 Harbour Road.</p>
    </section>
  </main>
  <div class="notices card" data-proto-variant="card" role="status" hidden></div>
  <div class="notices chip" data-proto-variant="chip" role="status" hidden></div>

  <script>
    // Prototype behavior: render a fired state into every variant so switching keeps the same data.
    const NOTICES = {
      success: { tone: "ok", title: "Order updated", body: "Delivery moved to Dec 2." },
      error: { tone: "bad", title: "Couldn’t update the order", body: "Connection failed.", action: "Retry" },
      loading: { title: "Saving…", body: "Updating order 1042." },
      long: { tone: "ok", title: "Address saved", body: "Deliveries for order 1042 and every later order now go to Flat 4, 12 Harbour Road, Westfield." },
    };
    function fire(id) {
      for (const region of document.querySelectorAll("[data-proto-variant]")) {
        if (id === "clear") { region.replaceChildren(); continue; }
        const data = NOTICES[id];
        const notice = document.createElement("div");
        notice.className = "notice";
        notice.innerHTML = "<b></b><span></span>";
        const show = (next) => {
          notice.dataset.tone = next.tone ?? "";
          notice.querySelector("b").textContent = next.title;
          notice.querySelector("span").textContent = next.body;
        };
        show(data);
        if (data.action) notice.insertAdjacentHTML("beforeend", `<button type="button">${data.action}</button>`);
        if (id === "loading") setTimeout(() => show(NOTICES.success), 1200);
        region.append(notice);
        while (region.children.length > 3) region.firstElementChild.remove();
      }
    }
    // In-app navigation goes through the harness so both frames follow.
    document.addEventListener("click", (event) => {
      const link = event.target.closest("[data-goto]");
      if (!link) return;
      event.preventDefault();
      window.proto.command({ set: { page: link.dataset.goto } });
    });
  </script>

  <script>
    // Harness receiver: keep as is. Applies state, URL parameters, shortcuts and review-page messages.
    (() => {
      const P = window.PROTO;
      const root = document.documentElement;
      const embedded = window.parent !== window;
      const state = P.readState(location.search);

      function render() {
        root.dataset.theme = state.theme ?? "";
        root.dataset.motion = state.motion;
        for (const el of document.querySelectorAll("[data-proto-variant]")) el.hidden = el.dataset.protoVariant !== state.v;
        for (const el of document.querySelectorAll("[data-proto-page]")) el.hidden = el.dataset.protoPage !== state.page;
        if (embedded) return;
        // Keep other parameters, such as fire, so a reload repeats the capture.
        const url = new URL(location.href);
        for (const [key, value] of Object.entries(state)) if (value) url.searchParams.set(key, value);
        try { history.replaceState(history.state, "", url); } catch { /* Switching still works. */ }
      }

      function replay() {
        const variant = document.querySelector(`[data-proto-variant="${state.v}"]`);
        if (!variant || !P.hasMotion(state.v)) return;
        // Re-insert children so CSS entrance animations run again.
        variant.replaceChildren(...variant.children);
        variant.dispatchEvent(new CustomEvent("variant:replay"));
      }

      function apply(command) {
        if (command.set) { Object.assign(state, command.set); render(); }
        if (command.fire) fire(command.fire);
        if (command.replay) replay();
      }

      // Inside the review page, commands go to the parent, which sends them to every frame.
      const command = (cmd) => (embedded ? window.parent.postMessage({ type: "proto", command: cmd }, "*") : apply(cmd));
      window.proto = { command, state };

      addEventListener("message", (event) => {
        if (event.source === window.parent && event.data?.type === "proto") apply(event.data.command);
      });
      document.addEventListener("keydown", (event) => {
        const cmd = P.command(event, state);
        if (!cmd) return;
        event.preventDefault();
        command(cmd);
      });

      render();
      const fires = new URLSearchParams(location.search).get("fire");
      for (const id of fires ? fires.split(",") : []) if ((P.fires ?? []).some((f) => f.id === id)) fire(id);
    })();
  </script>
</body>
</html>
```

`index.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Review page</title>
  <style>
    /* Harness chrome: fixed neutral values, never project tokens. */
    * { box-sizing: border-box; }
    body { margin: 0; display: grid; grid-template-columns: 248px 1fr; height: 100vh; background: #2a2b2e;
      color: #f2f2f3; color-scheme: dark; font: 13px/1.4 system-ui, sans-serif; }
    .panel { display: flex; flex-direction: column; gap: 18px; padding: 18px 16px; overflow-y: auto;
      background: #1c1d1f; border-right: 1px solid #333; }
    h1 { margin: 0; font-size: 15px; font-weight: 600; }
    h2 { margin: 0 0 6px; font-size: 11px; font-weight: 600; color: #9a9ca2; }
    p { margin: 4px 0 0; color: #9a9ca2; font-size: 12px; }
    a { color: #f2f2f3; }
    section { display: grid; gap: 4px; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    button { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between;
      gap: 8px; min-height: 32px; padding: 4px 10px; border-radius: 7px; background: #2b2c30; color: #e6e6e8;
      cursor: pointer; }
    button:hover { background: #36373c; }
    button[hidden] { display: none; }
    button[aria-pressed="true"] { background: #f2f2f3; color: #151618; }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
    button small { display: block; opacity: 0.7; font-size: 11.5px; }
    kbd { font: 11px ui-monospace, monospace; opacity: 0.6; }
    .stage { display: flex; align-items: flex-start; gap: 28px; padding: 24px; overflow: auto; }
    figure { margin: 0; display: grid; gap: 8px; flex: none; }
    figcaption { color: #9a9ca2; font-size: 12px; }
    .device { overflow: hidden; border-radius: 18px; background: #000;
      box-shadow: 0 0 0 1px #3a3b3f, 0 20px 50px rgb(0 0 0 / 0.4); }
    .device iframe { display: block; border: 0; transform-origin: 0 0; }
    .menu { display: none; }
    /* Small screens: the narrowest frame fills the screen and the sidebar opens from the Menu button. */
    @media (max-width: 637px) {
      body { display: block; height: 100dvh; overflow: hidden; }
      .stage { height: 100%; padding: 0; overflow: hidden; }
      figure:not([data-primary]), figcaption { display: none; }
      figure[data-primary] { width: 100%; height: 100%; }
      figure[data-primary] .device { width: 100% !important; height: 100% !important; border-radius: 0;
        box-shadow: none; }
      figure[data-primary] iframe { width: 100%; height: 100%; }
      .panel { position: fixed; inset: 0 0 0 auto; z-index: 2; width: min(300px, 85vw);
        padding-bottom: 72px; border-right: 0; border-left: 1px solid #333;
        box-shadow: 0 0 40px rgb(0 0 0 / 0.5); }
      body:not(.menu-open) .panel { display: none; }
      .menu { display: flex; position: fixed; z-index: 3; right: max(12px, env(safe-area-inset-right));
        bottom: max(12px, env(safe-area-inset-bottom)); min-height: 44px; padding: 0 18px;
        border-radius: 22px; background: #1c1d1f; color: #f2f2f3; font-weight: 600;
        box-shadow: 0 0 0 1px #3a3b3f, 0 6px 20px rgb(0 0 0 / 0.35); }
      .menu:hover { background: #2b2c30; }
    }
  </style>
  <script src="proto.js"></script>
</head>
<body>
  <aside class="panel" id="controls" aria-label="Review controls">
    <div><h1 id="title"></h1><p>Prototype with synthetic data. Every control applies to every frame.</p></div>
  </aside>
  <main class="stage"></main>
  <button class="menu" type="button" aria-controls="controls" aria-expanded="false" hidden>Menu</button>
  <script>
    (() => {
      const P = window.PROTO;
      const panel = document.querySelector(".panel");
      const stage = document.querySelector(".stage");
      const menu = document.querySelector(".menu");
      menu.hidden = false; // Shown only once scripts run, since it does nothing without them.
      const small = matchMedia("(max-width: 637px)");
      const state = P.readState(location.search);
      const frames = [];
      const pressable = [];
      document.getElementById("title").textContent = P.title;
      document.title = `${P.title}: review`;

      function button(label, key, onClick, pressed) {
        const el = document.createElement("button");
        el.type = "button";
        el.innerHTML = "<span></span>";
        el.firstChild.append(...(Array.isArray(label) ? label : [label]));
        if (key) el.insertAdjacentHTML("beforeend", `<kbd>${key.toUpperCase()}</kbd>`);
        el.addEventListener("click", onClick);
        if (pressed) pressable.push([el, pressed]);
        return el;
      }
      function section(name, buttons, row, key) {
        if (!buttons.length) return;
        const el = document.createElement("section");
        const wrap = row ? document.createElement("div") : el;
        el.innerHTML = `<h2>${name}${key ? ` <kbd>${key}</kbd>` : ""}</h2>`;
        if (row) { wrap.className = "row"; el.append(wrap); }
        wrap.append(...buttons);
        panel.append(el);
      }
      const choose = (key, value) => send({ set: { [key]: value } });

      // Sections appear only when they apply to this prototype.
      if (P.variants.length > 1) section("Direction", P.variants.map((v, i) => {
        const note = document.createElement("small");
        note.textContent = v.note ?? "";
        return button([v.name, note], String(i + 1), () => choose("v", v.id), () => state.v === v.id);
      }));
      section("Fire", (P.fires ?? []).map((f) => button(f.label, f.key, () => send({ fire: f.id }))));
      // Toggle sections show their shortcut in the heading: P, D and M step to the next choice.
      if ((P.pages ?? []).length > 1) section("Page", P.pages.map((pg) =>
        button(pg.label, "", () => choose("page", pg.id), () => state.page === pg.id)), P.pages.length === 2, "P");
      if ((P.themes ?? []).length > 1) section("Theme", P.themes.map((t) =>
        button(t[0].toUpperCase() + t.slice(1), "", () => choose("theme", t), () => state.theme === t)), true, "D");
      // Replay shows only while the current variant has motion.
      const replay = button("Replay", "R", () => send({ replay: true }));
      if (P.anyMotion) {
        section("Motion", [
          button("Full", "", () => choose("motion", "full"), () => state.motion === "full"),
          button("Reduced", "", () => choose("motion", "reduce"), () => state.motion === "reduce"),
        ], true, "M");
        panel.lastElementChild.append(replay);
      }
      const standalone = document.createElement("p");
      standalone.innerHTML = 'Open <a target="_blank">app.html</a> alone at any size; it takes the same shortcuts.';
      panel.append(standalone);

      // On small screens the narrowest frame fills the screen.
      const primary = P.viewports.reduce((a, b) => (b.width < a.width ? b : a));
      for (const vp of P.viewports) {
        const figure = document.createElement("figure");
        if (vp === primary) figure.dataset.primary = "";
        const caption = document.createElement("figcaption");
        const box = document.createElement("div");
        const frame = document.createElement("iframe");
        box.className = "device";
        frame.title = `${vp.label} preview`;
        frame.width = vp.width;
        frame.height = vp.height;
        frame.src = `app.html${P.query(state)}`;
        // Send the current settings on load, for frames that can't read them from their address.
        frame.addEventListener("load", () =>
          frame.contentWindow?.postMessage({ type: "proto", command: { set: { ...state } } }, "*"));
        box.append(frame);
        figure.append(caption, box);
        stage.append(figure);
        frames.push({ vp, frame, box, caption });
      }

      function paint() {
        for (const [el, pressed] of pressable) el.setAttribute("aria-pressed", String(pressed()));
        replay.hidden = !P.hasMotion(state.v);
        standalone.querySelector("a").href = `app.html${P.query(state)}`;
        try { history.replaceState(history.state, "", P.query(state)); } catch { /* Controls still work. */ }
      }

      // Every command, from the sidebar, a shortcut or a frame, reaches every frame.
      function send(command) {
        if (command.set) { Object.assign(state, command.set); paint(); }
        for (const { frame } of frames) frame.contentWindow?.postMessage({ type: "proto", command }, "*");
      }
      addEventListener("message", (event) => {
        if (event.data?.type !== "proto") return;
        if (frames.some(({ frame }) => frame.contentWindow === event.source)) send(event.data.command);
      });
      // Small screens: the Menu button opens the sidebar; choosing a control closes it again.
      function setMenu(open) {
        document.body.classList.toggle("menu-open", open);
        menu.setAttribute("aria-expanded", String(open));
        menu.textContent = open ? "Close" : "Menu";
        if (open) panel.querySelector("button")?.focus();
        else if (panel.contains(document.activeElement)) menu.focus();
      }
      menu.addEventListener("click", () => setMenu(menu.getAttribute("aria-expanded") !== "true"));
      panel.addEventListener("click", (event) => {
        if (small.matches && event.target.closest("button")) setMenu(false);
      });
      small.addEventListener("change", () => setMenu(false));
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") return setMenu(false);
        const command = P.command(event, state);
        if (!command) return;
        event.preventDefault();
        send(command);
      });

      // Fit frames marked fit into the remaining width and show the scale in the caption.
      function fit() {
        const style = getComputedStyle(stage);
        const fixed = frames.filter((f) => !f.vp.fit).reduce((sum, f) => sum + f.vp.width, 0);
        const fitting = frames.filter((f) => f.vp.fit);
        const room = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          - fixed - parseFloat(style.columnGap) * (frames.length - 1);
        for (const { vp, frame, box, caption } of frames) {
          const scale = vp.fit ? Math.min(1, Math.max(0.25, room / fitting.length / vp.width)) : 1;
          box.style.width = `${vp.width * scale}px`;
          box.style.height = `${vp.height * scale}px`;
          frame.style.transform = scale === 1 ? "" : `scale(${scale})`;
          caption.textContent = `${vp.label}, ${vp.width} × ${vp.height}` + (vp.fit ? ` at ${Math.round(scale * 100)}%` : "");
        }
      }
      new ResizeObserver(fit).observe(stage);
      paint();
    })();
  </script>
</body>
</html>
```

Open `index.html` directly or serve the folder with the prototype's existing preview. If a browser
refuses the address update, the controls still work, but the address does not keep the settings.

## Check the harness

Before presenting, open the review page from the way the reviewer will open it, `file://` or a
server, and confirm a clean console. Use every sidebar control and confirm it applies to both frames:
each variant, each fire state, each page, each theme, both motion settings, and Replay when present.
Press every shortcut on the review page and again with focus inside a frame, and confirm that keys
with Alt, Control, or Meta, or typed into an editable field, do nothing. Resize the window and
confirm the desktop caption's scale follows. Narrow it to 390 px and confirm the app fills the
screen, the Menu button opens every section, each control works from it, and Escape closes it. Open `app.html` alone, reload it with each URL parameter
set to a value other than the default, and confirm its shortcuts. Confirm that only the intended
variants appear, and that components inside a variant that carry their own `data-variant` stay
visible. These checks prove only the harness. Each variant still needs its own design verification.
