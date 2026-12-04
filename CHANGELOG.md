# Changelog

**English** · [中文](CHANGELOG.zh-CN.md)

---

All notable changes to byob will be documented here.

## [Unreleased]

### A tab group per agent

- Tabs an agent opens go into a group of its own, named after the AI tool and project — "Claude · byob", "Codex · thesis" — instead of one shared "byob" group. Each group gets a colour no other group in its window has (the title picks the first choice, so a session keeps its colour; red and grey only when the rest are taken). `BYOB_GROUP` in the MCP server env sets the name. The project is the client's first root, or else the folder it started byob in.
- `browser_tabs` list says which group an agent tab is in.
- The toolbar popup lists the agent groups — show, collapse or close each (close asks once) — and marks recent activity and hand-offs with the agent they came from; the "needs you" notification names it too. Popup and notification follow Chrome's language (English / 中文).
- An MCP server older than the extension doesn't say who it is; its tabs keep going into the plain "byob" group.

### Every AI tool

- Setup offers Claude Code (plugin + Skill), Codex CLI and Gemini CLI; the ones installed start ticked. Gemini is now registered for the user (`--scope user`) instead of only the byob folder. Any other tool: paste one line from [Other AI tools](README.md#other-ai-tools) to its AI and it adds byob itself; setup prints the command it needs.
- Clients that don't re-read their tool list (Codex, Qwen Code, and any client not known to) get every tool from the start; before, the extra tools stayed out of their reach. Claude Code, Gemini CLI, Copilot and VS Code still start with the everyday set. `BYOB_TOOLS=core|full` overrides.
- Server instructions: a short guide every client puts in front of its model — the essentials of the Skill, for tools that don't have it.
- Tool schemas no longer contain `$ref` pointers (`browser_drag`'s `to`), which Codex handed to its model unresolved.
- Codex and Cline stop waiting for a tool call after 60 s, so there byob keeps a call's own waiting under 50 s: a hand-off answers "still waiting" and the agent calls again; other timeouts say to call again.
- `bun run unsetup` still removes the entries older setups wrote to Cursor, Windsurf and Cline configs, and reminds you of `gemini mcp remove --scope user byob`.

### Docs

- README: the hand-written JSON for Cursor / Windsurf / Cline gave way to [Other AI tools](README.md#other-ai-tools); a leftover line saying credential fields are redacted is gone (they aren't since 0.7).

## [0.7.0] — 2026-11-24

### Open by default

byob runs on your own machine for your own agent, so the guards now start open and you narrow them if you want.

- `browser_evaluate` is on and a core tool (no `browser_enable_tools` needed); `BYOB_ALLOW_EVAL=0` turns it off.
- Login pages (Google / Microsoft / Apple), `file://` and `chrome://` are no longer blocked by default; `bun run policy --allow-auth off --allow-file off` blocks them again.
- Password / one-time-code / card fields are no longer redacted (set `REDACT_CREDENTIALS` back to `true` in `sensitive.ts` to redact).
- When the debugger can't attach to a special page, the error quotes Chrome and says what to do: other extensions' pages need Chrome started with `--extensions-on-chrome-urls`; `chrome://` pages are never debuggable by an extension (verified on Chrome 154).

### Claude Code Code Mode

In Code Mode the model calls tools from JavaScript, so a script — not the model — reads each result first. byob notices (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1` in its environment) and answers in a form a script can use:

- **Results are JSON**, which Code Mode turns into objects: `(await browser_navigate({url})).tabId`. In Code Mode each tool's description ends with what it returns. `browser_fetch` gives a JSON body already parsed (`json`), `browser_evaluate` the bare `value`, `browser_network` stop its `records`, `browser_batch` one `{tool, ok, result | error}` per step.
- **Errors are JSON**: the call throws and `e.detail` is `{error, message, hint}`, so a script can branch on `stale_ref`, `timeout`, ….
- **Every tool is listed from the start.** Code Mode loads tool definitions only when a script looks them up, so hiding tools saved nothing, and a tool turned on with `browser_enable_tools` only appeared after the script that asked for it had ended.
- **Screenshots return their file path** (look with `Read`); `inline:true` attaches the image as before. A loop of screenshots no longer fills the context.
- **Results up to ~400k characters arrive whole** (byob raises Claude Code's 50k limit with `_meta["anthropic/maxResultSizeChars"]`); a bigger one keeps its shape with long strings and arrays cut, and `_truncated.file` holds the whole JSON.
- `BYOB_OUTPUT=json|text` and `BYOB_TOOLS=core|full` override the detection. Other clients are unchanged.

### Added

- **`browser_fetch`** — request a URL / API with the browser's login and get status, headers and body (JSON pretty-printed). `from:"page"` runs in the tab's isolated world (same-origin, cookies and CSRF headers, page can't patch fetch); `from:"extension"` sends from byob itself — any site, no CORS. `savePath` keeps the whole body, binary included.
- **`browser_userscript`** — resident scripts: JavaScript Chrome runs on every load of matching pages, in every tab, across reloads and restarts (a built-in Tampermonkey). Built on `chrome.userScripts`; the user turns on "Allow User Scripts" for byob once. byob keeps its own copy and re-registers after an extension reload.
- `scripts/chrome-unleashed.sh` — quits Chrome and reopens it with `--extensions-on-chrome-urls --silent-debugger-extension-api --restore-last-session` (other extensions' pages, no debugging banner, tabs restored).
- e2e: `BYOB_E2E_CHROME_ARGS` adds launch flags to the test browser; `startE2E({mcpEnv})` and `BYOB_E2E_JSON=1 bun e2e/explore.ts` run the MCP server as Code Mode does. The harness no longer inherits Code Mode from the shell it runs in.

### Changed

- `browser_userscript` moved to the extra tools (`browser_enable_tools {groups:["userscript"]}`): the everyday tool list is back under 17k characters.


### Fixed

- **Opening several URLs at once no longer lands them all in one tab.** Parallel `browser_navigate` calls without `tabId` (a script's `Promise.all`, or a client that runs tool calls concurrently) all reused the working tab, each replacing the page of the one before, and every caller was told its URL had opened. While one call is loading the working tab, the others now get tabs of their own; the same goes for `browser_read` / `browser_screenshot` with `url`.
- The committed plugin bundle (and the bridge bundle) no longer embed the absolute path of the machine that built them (undici's `__filename`); CI's "bundle is up to date" check can pass.
- `bun run doctor` no longer reports "no signing key" next to a valid extension ID.
- **Coming back to the computer no longer cancels the agent's work.** The
  wake detector treated "no keyboard/mouse input for 60 s" as a system
  sleep: watching an agent work for a minute and then touching the mouse
  aborted every call in flight, ended network recordings and intercepts and
  detached every tab. It now needs the 60 s alarm to have actually stalled.
- **Stopping a network recording no longer disconnects the tab.** It used to
  detach the debugger session every other tool shares, which also ended a
  video recording, dropped intercept rules and cleared emulation. The
  Network domain is now reference-counted between recordings and
  `browser_emulate` (offline / headers), so stopping one leaves the others
  running, and `emulate {reset:true}` no longer stops a recording.
- **A failed attach no longer locks the tab.** When a step after
  `chrome.debugger.attach` failed (a hung page, a cancelled call), the
  attachment stayed behind untracked and every later call on that tab failed
  with `cdp_attach_failed` until the tab was closed. byob now detaches before
  retrying, frees an orphaned attachment of its own, and runs one attach per
  tab at a time (parallel calls used to race and one would fail).
- **Snapshots after an action respect the site policy.** `snapshot:true` on a
  click that landed on a blocked page (a denied host, a sign-in page) used to
  return that page's content; it now reports `snapshot:true failed`.
- `browser_read {format:"html"}` redacts password / card / one-time-code
  fields; React mirrors typed values into the `value` attribute.
- `browser_read {url, tabId}` checks the tab against the site policy before
  navigating it.
- `browser_navigate` reports a "Leave site?" prompt right away
  (`dialog_open`) instead of waiting out the timeout and saying "still
  loading".
- Execution-context bookkeeping is per tab and per CDP session: closing an
  iframe in one tab could break `framePath` calls in another.
- A dialog that was closed while byob wasn't watching no longer leaves every
  tool answering `dialog_open`.
- Element refs and the console cursor stay unique across extension restarts
  (refs are reserved in persisted blocks; a stale `since` reads from the
  start and says so). Console messages are no longer duplicated when byob
  re-attaches to a tab.
- When the bridge disconnects, the extension stops the calls nobody will
  collect and releases their tab locks.
- `browser_type` accepts fields that reformat input (card / phone masks,
  upper-casing) or cut it at `maxlength`, and reports the final value
  instead of failing and overwriting it. `clear:false` appends at the end of
  a contenteditable.
- `browser_find` check/uncheck reads the checkbox behind a label and checks
  the result (it used to toggle blindly). `nth` beyond `limit` works.
- `browser_drag` refuses when both ends can't be on screen together, instead
  of pressing on whatever moved under the old coordinates.
- A second `browser_network intercept` on the same tab is refused with the
  existing id (two intercepts silently broke each other).
- `browser_download_images` restores the page's visibility state afterwards
  and skips image URLs blocked by the site policy.
- `browser_batch` keeps the whole output of non-action steps (tabs, storage,
  evaluate, network …) and their images; cut lines are counted.
- The MCP server forgets its working tab when Chrome restarts (tab ids are
  reused), so it can't navigate one of your tabs by mistake.
- Bridge: a request over 1 MiB (Chrome's limit towards the extension) is
  refused instead of killing the connection; a client that disconnects
  cancels its command; `download_images` requires an absolute `saveDir`
  (`~/` is expanded); aborted uploads leave no partial files.
- **`bridge.log` no longer records page content.** It used to log the first
  300 characters of every message, which included page text, cookie values
  and form contents. Now only the message type, id, error code and size are
  logged, and the log is rotated at 5 MB.
- Setup: an MCP client config that isn't valid JSON is left alone (it used to
  be replaced by one containing only byob); setup waits for the *new* bridge
  instead of declaring success while the old one still runs; Chromium and
  Edge on Linux and browsers in `~/Applications` get the manifest.
- `byob policy` merges each browser's own lists (it copied the first
  browser's lists to all of them).
- `bun run doctor` works under non-English locales, checks every browser's
  manifest (target and extension ID), shows bridge and extension versions,
  and no longer suggests deleting the extension key.
- `install.sh` upgrades cleanly over a rebuilt plugin bundle or a pinned tag.
- `uninstall` also removes byob from the Cursor / Windsurf / Cline configs.

### Added

- **Hand a tab to the user: `browser_wait {user: "Log in, then click Done"}`.**
  For logins, CAPTCHAs, 2FA, payment confirmations — anything the agent
  must not or cannot do. byob brings the tab to the front, shows a
  notification and a `!` badge, and waits for Done / I can't in the toolbar
  popup or the notification (extension UI a page can't click). Works on
  sign-in pages byob itself is kept out of. A timeout returns `pending`;
  a later wait picks up the answer.
- **Toolbar popup with a pause switch.** Bridge status, Pause / Resume
  (refuses every call with `paused` and stops what is running; only the
  popup can resume), pending hand-overs, and the last 50 calls — tool,
  site, duration, result, never parameters. Badge: `!` / `II` / green dot.
- **Downloads.** An action that starts a download reports it ("downloaded
  report.csv (12 KB) → path"); the new extra tool `browser_downloads` waits
  for one and returns its path. Only downloads byob's actions started are
  ever listed.
- **PDFs in `browser_read`**: a PDF tab or URL is read as text with page
  markers, logged-in PDFs included (fetched inside the page with its
  cookies, parsed by pdf.js shipped in the extension).
- **`browser_read {urls}`** reads up to 10 pages at once in background tabs
  and closes them afterwards; one failing page doesn't fail the call.
- **Cookies for other tools.** `browser_storage` cookie output ends with a
  ready `Cookie:` header; `savePath` writes a Netscape `cookies.txt`
  (curl -b, wget, yt-dlp), mode 0600.
- **Network inside cross-site iframes.** Recordings and intercepts now see
  requests of payment widgets, sign-in buttons and other embeds.
- **`browser_network stop {waitFor: N}`** waits for N matching requests
  (record → click → stop) and shows their replies.
- **`bun run setup --extension-id <id>`** lets another build of the
  extension connect (a Chrome Web Store copy, a teammate's build); it is
  remembered for later setups.
- `BYOB_E2E_RUN=<name>` runs e2e in its own profile, so several checkouts
  can test at once.
- `browser_upload_file` works on a button that opens a file picker: the OS
  dialog is intercepted and the files go to the input it was for.
- `browser_find {framePath}`, and `within` set to an iframe's ref, search
  inside iframes.
- `browser_scroll` without a target scrolls an app shell's main container
  when the page itself doesn't scroll.
- `browser_select` works on a hidden native `<select>` (Chosen, select2 …)
  and refuses disabled options.
- A one-time warning when the extension and the MCP server versions differ
  (typically: plugin updated, extension not reloaded yet). Error hints tell
  the agent what to ask the user instead of naming CLI commands it can't
  run.
- `browser_snapshot` says when content was cut at `maxDepth`;
  `browser_read {format:"links"}` honours `filter` and `maxChars`.
- CI checks that the committed plugin bundle is up to date and that every
  version number matches (`shared/src/version.ts`).

## [0.6.0] — 2026-09-29

### Changed

- **Smaller default tool list.** Agents start with 20 everyday tools
  (~14.7k characters of definitions, was ~22.8k for 25). `browser_network`,
  `browser_emulate`, `browser_inspect`, `browser_clipboard`,
  `browser_download_images`, `browser_evaluate` and the new `browser_record`
  appear when the agent calls the new `browser_enable_tools {groups?}`, which
  sends MCP `tools/list_changed`. `BYOB_TOOLS=full` lists all 26 from the
  start (~18.9k). `browser_batch` runs only tools that are currently listed.
  Tool schemas no longer carry `$schema` / `additionalProperties:false`
  boilerplate, and parameter descriptions that repeated the tool description
  were dropped.
- **`bun run setup` no longer runs byob from the repo.** It bundles the
  bridge into one file and installs it, plus the plugin's MCP server, under
  `~/.byob` (`bridge/byob-bridge.mjs`, `mcp/byob-mcp.mjs`), run by Node.
  Pulling, switching branches or moving the checkout no longer changes what
  Chrome runs; re-run `bun run setup` to upgrade. Contributors use
  `bun run setup:dev` for the old run-from-source launcher, and
  `bun run doctor` says which one is installed.

### Added

- **`browser_record`** (extra tool): `start` → act → `stop` records a tab to a
  `.webm` video (default `~/.byob/recordings/`, or an absolute `savePath`)
  and reports path, duration and size. Frames come from CDP screencast, with
  a screenshot fallback so background tabs record too; the offscreen
  document encodes them (canvas + MediaRecorder, duration patched in so the
  file seeks). No `tabCapture`, so no user gesture needed. Survives
  navigations; ends cleanly on tab close, debugger detach, 40 MB or 10 min.
- **`browser_screenshot {diff:true}`** compares with the tab's previous
  screenshot (same region and size) in the service worker and reports the
  changed share of pixels plus up to 10 merged boxes around the changes (CSS
  px), with the changes highlighted on the returned image. A different size
  (e.g. element vs viewport) says so and returns the plain screenshot.
- GitHub Actions CI: typecheck + unit tests on Ubuntu and macOS; e2e (source
  and release bundles) on Ubuntu with headless Chrome for Testing.

### Fixed

- **Operations on one tab no longer interleave.** Two sessions (or parallel
  calls) acting on the same tab could mix their keystrokes, steal focus or
  click while another call had the page scrolled. The extension now runs one
  operation per tab at a time, in arrival order. `browser_tabs`,
  `browser_console`, `browser_dialog`, `browser_clipboard` and `browser_wait`
  don't queue (a dialog must always be answerable), and a queued call can be
  cancelled.
- `bun test` spawned test bridges against the real `~/.byob` registry; the
  test preload now points `BYOB_HOME` at a temp dir.
- The e2e harness no longer reads `~/.byob/extension-key.pem` (it generates a
  throwaway key) and writes the Native Messaging manifest only into its own
  profile.

## [0.5.0] — 2026-09-29

A rebuild of the browser engine and the tool surface, borrowing the best
ideas of Vercel's agent-browser while keeping byob's extension architecture:
no remote-debugging port, no approval prompt per connection, your real
logged-in Chrome.

### Changed — tool surface (breaking)

40 tools became 25, and their definitions shrank from ~36k to ~23k
characters of context. Old → new:

| v0.4 | v0.5 |
|---|---|
| `browser_list_tabs`, `browser_new_tab`, `browser_switch_tab`, `browser_close_tab`, `browser_history` | `browser_tabs` (action) |
| `browser_navigate`, `browser_go_back`, `browser_go_forward`, `browser_reload` | `browser_navigate` (action) |
| `browser_read`, `browser_read_markdown`, `browser_get_html`, `browser_extract_table` | `browser_read` (format) |
| `browser_screenshot`, `browser_print_pdf` | `browser_screenshot` (format: pdf) |
| `browser_wait_for` | `browser_wait` |
| `browser_get_console_logs` | `browser_console` |
| `browser_get_cookies`, `browser_set_cookies`, `browser_get_storage` | `browser_storage` |
| `browser_get_js_dialog`, `browser_handle_js_dialog` | `browser_dialog` |
| `browser_clipboard_read_text`, `browser_clipboard_write_text` | `browser_clipboard` |
| `browser_start/stop_record_network`, `browser_intercept_start/stop` | `browser_network` |
| `browser_emulate_device` | `browser_emulate` |
| `browser_get_performance` | `browser_inspect` (performance) |
| `browser_eval` | `browser_evaluate` |
| `selector: "byob:idx=N"` | `ref: "eN"` |

New: `browser_find`, `browser_batch`, `browser_inspect`.

### Added

- **Element refs** (`[ref=e12]`) bound to Chrome's backend node ids: stable
  across snapshots, never reused, refused after navigation, re-found by
  role + name after a re-render. They work inside iframes — including
  cross-origin ones — with no extra arguments.
- **Actionability auto-wait**: actions wait until the target is attached,
  visible, stable, enabled and actually on top; errors name the covering
  element.
- **Effects reporting**: actions report navigation (and wait for it),
  same-document URL changes, new tabs and JS dialogs. A click that opens
  `confirm()` no longer hangs.
- **Snapshots**: clickable-`div` detection from Chrome's own listener data and
  `cursor:pointer` (without the false positives of event-delegating
  containers), iframes inline, `interactive` mode, scoping, `diff`, output
  budget, credential redaction. `snapshot:true` on actions returns the diff.
- **`browser_find`** (role/name, text, label, placeholder, alt, title,
  testId) with immediate click / fill / check actions.
- **`browser_batch`**: many steps in one call.
- **Keyboard**: US layout with real `code` / `keyCode` / text — Enter submits
  forms, Tab moves focus; `ControlOrMeta`, macOS editing shortcuts.
- **Typing** that works with React/Vue-controlled inputs and contenteditable;
  per-key mode for autocompletes.
- **Reading**: Readability + a DOM→markdown walker run in the page;
  `outline`, `filter`, `links`, `tables`, cleaned `html`.
- **Screenshots** at CSS-pixel resolution returned to the model as images;
  `annotate` (ref labels drawn on the image, not the page), `ifChanged`,
  element capture, PDF.
- HTML5 drag-and-drop, container scrolling with position reporting,
  per-tab console buffer, emulation of color scheme / reduced motion /
  geolocation / timezone / locale / offline / headers.
- Per-session **working tab**; agent tabs open in the background in a
  **byob** tab group and the user's own tab is never navigated away.
- Results rendered as compact text; oversized results are saved to
  `~/.byob/outputs/` with the path in the reply.
- `bun run policy` (`byob policy`) shows and edits the site allow/deny
  lists. It is deliberately not an MCP tool.
- End-to-end test suite on Chrome for Testing (`BYOB_E2E=1 bun test e2e`).

### Changed

- byob's page scripts run in an isolated world: no `window.__byob*`, no
  `data-byob-*` attributes, no prototype patching, and reading a page no
  longer resets the user's scroll position.
- The bridge is a thin generic pipe; jsdom, turndown and the Readability
  server moved out of it.
- The Native Messaging launcher uses a version-less node path, so
  `brew upgrade node` no longer breaks it.
- Execution-context tracking ignores isolated worlds of other extensions.

### Removed

- The `notifications` permission. `tabGroups` was added.

### Upgrading

Pull, then `bun run setup` (rebuilds the extension and rewrites the
launcher), reload the extension in `chrome://extensions`, and update the
Claude Code plugin (`/plugin` → byob → update, or re-run setup).

## [0.4.1] — 2026-07-30

### Fixed

- Duplicate Native Messaging bridge launches now treat `EADDRINUSE` and
  `EEXIST` as normal single-instance contention instead of uncaught failures.
- A losing bridge no longer removes the winning process's IPC socket or
  registry entry; cleanup is restricted to resources owned by the exiting PID.
- Chrome closing the Native Messaging stdout pipe now produces a normal
  `stdout_closed` shutdown instead of an uncaught `EPIPE`.
- Added process-level regression tests that reproduce simultaneous bridge
  startup and a closed stdout pipe.

## [0.4.0] — 2026-07-30

### Added — Claude Code plugin

- **Installable Claude Code plugin** — the repository is now a Claude plugin
  marketplace. The `byob` plugin bundles its MCP server and a
  `/byob:control-chrome` Skill, so Claude Code users no longer need a separate
  `claude mcp add`. The setup flow installs or updates the marketplace and
  plugin idempotently.
- **Standalone MCP bundle** — release builds generate a self-contained Node.js
  server under `plugins/byob/servers/`, suitable for Claude's plugin cache
  without workspace dependencies.

### Added — browser-runtime parity

- **`browser_snapshot`** — compact accessibility-tree snapshots with stable
  `[byob:N]` element references, semantic nesting, output budgets, sensitive
  field redaction, and support for unlabelled icon controls.
- **Tab lifecycle tools** — `browser_new_tab` and `browser_reload`.
- **Explicit JavaScript-dialog tools** — `browser_get_js_dialog` and
  `browser_handle_js_dialog`. Alerts, confirms, prompts, and beforeunload
  dialogs are observed but never accepted automatically.
- **Session data tools** — `browser_history`,
  `browser_clipboard_read_text`, and `browser_clipboard_write_text`.
- **Coordinate/CUA-style operation** — click/double-click and hover accept
  viewport coordinates, type can target the focused element, scroll accepts a
  wheel gesture, and screenshots accept crop rectangles.
- The default MCP surface now exposes **40 tools**. `browser_eval` remains
  hidden unless `BYOB_ALLOW_EVAL=1` is explicitly set.

### Security

- **Per-site allow/deny policy** via `BYOB_ALLOWED_DOMAINS` and
  `BYOB_DENIED_DOMAINS`, enforced for CDP and non-CDP operations, including
  tools that receive only a `tabId`.
- Cached CDP sessions re-check the tab's live URL before reuse, preventing an
  allowed tab that navigated to a denied host from bypassing policy.
- URL policy is fully hydrated after service-worker wake before the first
  browser command is accepted.
- Credential-like password, OTP, card, and identity fields are redacted from
  interactive page output.

### Reliability and compatibility

- Windows Native Messaging now uses Named Pipes; setup detects Bun `.exe` and
  npm `.cmd` shims, reports CLI-registration failures, and handles locked
  launcher files during uninstall.
- Shared routes and declarative MCP tool registration replace duplicated
  client/server route spellings and hand-written registrations.
- Hardened Native Messaging framing, upload limits, cancellation, frame
  coordinate handling, CDP cleanup, storage truncation, and regex inputs.
- Quick install supports forks, pinned refs, Windows Git Bash/MSYS2, native Bun
  installation, and repeatable Claude plugin updates.

## [0.3.3] — 2026-04-28

### Fixed

- **`browser_eval`** now passes through CDP `exceptionDetails` (line/col/stack)
  in error envelopes so callers can debug the actual page-side throw instead of
  seeing a generic "Page threw during eval".
- **`browser_screenshot`** — bridge now `mkdir -p`s the parent directory of a
  user-supplied `savePath` before writing. Previously failed with `ENOENT` when
  the target directory didn't already exist.
- **`browser_screenshot`** — reported `width`/`height` now match the actual
  captured image: viewport size when `fullPage:false`, full scroll dimensions
  when `fullPage:true`. Previously always reported `documentElement.scrollHeight`,
  which mismatched the PNG when `fullPage:false`.
- **`browser_screenshot`** — over-size error hint now mentions
  `browser_emulate_device` as an additional escape valve alongside `fullPage:false`
  and `format:jpeg`.
- **URL guard** — `chrome-extension://` is no longer blocked. byob is itself an
  extension and CDP attaches to extension pages just fine; wallet/tooling
  extensions (Rabby, MetaMask, etc.) are common inspection targets.
- **URL guard** — `BYOB_ALLOW_FILE` / `BYOB_ALLOW_AUTH_DOMAINS` toggles are now
  actually wired up. Background SW hydrates the in-memory cache from
  `chrome.storage.local` at boot and listens to `storage.onChanged`. Set via
  the byob SW console: `chrome.storage.local.set({ BYOB_ALLOW_FILE: true })`.
  Previously the `envFlag` stub silently returned `false` while the
  `url_forbidden` hint kept telling users to set env vars that did nothing.

### Added

- **`browser_emulate_device`** — 4 desktop viewport presets so callers don't
  need `custom` for common sizes: `desktop-1366` (1366×768), `desktop-1440`
  (1440×900 @2×), `desktop-1080p` (1920×1080), `desktop-4k` (2560×1440 @2×).
  `desktop` (no suffix) still resets all overrides.

## [0.3.2] — 2026-04-27

### Added — Batch 3: 3 complex browser tools / 4 MCP tools (29 → 32)

- **`browser_intercept_start`** + **`browser_intercept_stop`** — Stateful
  request interception via CDP `Fetch` domain. Rules array with `urlPattern`
  (glob) or `urlRegex`, optional `methods` filter, and one of 5 actions:
  `block` / `fulfill` / `modify` (request) / `modifyResponse` / `passthrough`.
  `modifyResponse` supports `bodyReplace` (whole-body) or `bodyRegex` (in-place
  regex substitution) — text-like Content-Types only. Mirrors `record-network`'s
  stateful lifecycle (start returns `interceptId`; stop returns hit stats).
- **`browser_drag`** — Mouse drag from one point to another over `durationMs`
  with linear interpolation in `steps` substeps. `from` / `to` each accept a
  CSS selector OR `{x, y}` page coordinates. Triggers mouse events; HTML5
  `dragstart`/`drag`/`dragend` are NOT fired. Supports iframe (`framePath`).
- **`browser_emulate_device`** — Emulate viewport / DPR / touch / User-Agent
  via CDP `Emulation.*Override`. Presets: `iphone-17-pro-max`, `iphone-17`,
  `ipad-pro`, `pixel-9-pro`, `galaxy-s25-ultra`, `desktop` (resets). Or
  `custom: { width, height, deviceScaleFactor, mobile, userAgent? }`. Effect
  persists until reset or tab close.

### Added — error codes

- `intercept_not_found` — `intercept_stop` interceptId is unknown or already drained.

## [0.3.1] — 2026-04-26

### Added — Batch 2: 5 medium-complexity browser tools (24 → 29)

- **`browser_set_cookies`** — Write a cookie via `chrome.cookies.set` (counterpart
  to `browser_get_cookies`). Honors CHIPS partition keys and lowercase `sameSite`
  enum.
- **`browser_print_pdf`** — Save the current page as a PDF using CDP
  `Page.printToPDF` with streaming `IO.read`. Default save dir is `~/.byob/pdfs/`.
  Returns a file PATH (not data). Supports A4/Letter/Legal, landscape, page
  ranges, uniform margins, 120-second timeout.
- **`browser_get_storage`** — Read `localStorage` / `sessionStorage` for the
  page's origin. Supports iframe (`framePath`). Truncates over 1MB by default,
  dropping sessionStorage first then trimming localStorage keys lexicographically.
- **`browser_get_performance`** — Page Web Vitals (LCP/CLS/INP/FCP/TTFB) plus
  navigation timing (DCL, load, DNS, TCP, transfer size). Default 3000ms
  sampling window; INP requires real user interaction.
- **`browser_upload_file`** — Upload local files to `<input type="file">` via
  CDP `DOM.setFileInputFiles`. Bridge validates absolute paths and `fs.access`
  before forwarding to Chrome. Auto-fires `input` + `change` events. Supports
  iframe (`framePath`).

### Added — error codes

- `not_a_file_input` — `upload_file` selector is not `<input type="file">`.
- `file_not_found` — `upload_file` path is missing, non-readable, or non-absolute.

---

## [0.3.0] — 2026-04-26

### Added — 8 new tools (total 16 → 24)

- **`browser_scroll`** — scroll to top/bottom, scroll a selector into view, or
  scroll to an absolute Y coordinate. Returns final `scrollY` + `pageHeight`.
- **`browser_press_key`** — send a single keyboard event (Enter, Escape, Tab,
  F5, ArrowDown, etc.) with optional Alt/Control/Shift/Meta modifiers.
- **`browser_select`** — choose an `<option>` in a native `<select>` by value,
  label, or index. Dispatches `input` + `change` events so SPA frameworks
  pick it up.
- **`browser_close_tab`** — close a browser tab by tabId.
- **`browser_go_back` / `browser_go_forward`** — walk the tab's history one
  step in either direction. Returns `no_history` when the stack is empty.
- **`browser_hover`** — move the mouse over a selector via real CDP mouse
  events. Triggers tooltips and `:hover` dropdown menus.
- **`browser_get_html`** — return outerHTML (or innerHTML) of an element
  (or the whole document). Truncated to `maxBytes` (default 256 KB, max 8 MB)
  on a UTF-8 boundary.

### Added — error codes

- `option_not_found` — `<select>` has no matching `<option>` for the given
  value/label/index (used by `browser_select`).
- `no_history` — the tab's history stack has nothing to go back/forward to
  (used by `browser_go_back` / `browser_go_forward`).

### Added — internals

- 8 new schema unit tests covering required-field, XOR refinements, and
  default values for each new Input schema.

---

## [0.2.0] — 2026-04-25

### Added — 5 new tools (total 11 → 16)

- **`browser_get_console_logs`** — snapshot a tab's `console.log/warn/error`
  + uncaught exceptions via CDP `Runtime.consoleAPICalled` + `Runtime.exceptionThrown`.
- **`browser_read_markdown`** — page → clean markdown via Mozilla Readability +
  turndown. Conversion runs server-side in the bridge (jsdom) so the page
  itself never sees Readability's DOM.
- **`browser_extract_table`** — `<table>` → JSON. Two output shapes
  (`rows` for raw arrays, `objects` keyed by header text) and a
  `nthOfType` selector hint per table.
- **`browser_start_record_network` / `browser_stop_record_network`** — paired
  tools for HTTP + WebSocket capture. Output as JSON or HAR 1.2 (DevTools-
  compatible). Backed by a CDP `Network.*` accumulator with URL-pattern
  filtering and SW-eviction defence.

### Added — iframe support (the D track)

- **`framePath: string[]` parameter on 9 tools** —
  `browser_read / click / type / eval / wait_for / download_images / get_console_logs / read_markdown / extract_table`.
  Walks nested iframes by CSS selector at each level.
- **Cross-origin iframes (OOPIFs) work** via CDP
  `Target.setAutoAttach({ flatten: true })` — the extension transparently
  follows the auto-attached child sessions.
- **Page-level coordinate translation** for clicks inside nested iframes
  (frame-coords helper composes per-frame `getBoundingClientRect`).
- **4 new error codes**: `frame_not_found`, `frame_navigation_during_op`,
  `frame_attach_failed`, `frame_eval_blocked` — each carries
  `framePathIndex` + `reason` so the LLM knows exactly which hop failed.

### Added — cancel chain (the B.1 track)

- **End-to-end cancellation** — mcp-client `Ctrl+C` → bridge
  `POST /cancel` → Native Messaging cancel frame → handler `AbortSignal` →
  CDP detach. Pending `bridgePost` / `bridgeGet` promises reject with the
  new `ABORTED` error code instead of hanging until the 10-min cap.
- Per-call `requestId` is now plumbed through every layer, and every
  handler accepts an `AbortSignal`.

### Added — CDP fallback (the B.2 track)

- **`browser_eval` retries via `chrome.scripting.executeScript`** when CDP
  attach fails (e.g. DevTools is open on the tab). The fallback runs in
  the page world, returns the same shape, and sets
  `_meta.fallbackUsed: true` so callers can tell.

### Added — wake/sleep recovery (the B.3 track)

- **Dual detector** — `chrome.alarms` periodic tick + `chrome.idle` state
  change. On wake, in-flight recordings are aborted and every CDP session
  is detached so the next call starts clean.
- New `ABORTED_DUE_TO_WAKE` error code distinguishes wake-aborts from
  user `Ctrl+C`.

### Added — internals

- **70+ new unit tests** across schema, frame-resolver, har-converter,
  url-pattern, and handler abort plumbing (was sparse before).
- `nthOfType` selector hint added to `browser_extract_table` output for
  reliable click-by-table follow-ups.

### Fixed

- **`browser_extract_table` implicit-thead detection** — when the first
  `<tr>` is all `<th>` Chrome auto-wraps it in a `<tbody>`; we now treat
  that as the header row instead of returning empty results.
- **bridge GET routes accept `?_requestId=` query** — regression introduced
  by the cancel-chain plumbing (B.2) that broke `browser_list_tabs`
  briefly post-merge.

---

## [0.1.0] — 2026-04-25

### Added — flagship features

- **10 MCP tools** end-to-end: `browser_read`, `browser_screenshot`,
  `browser_click`, `browser_type`, `browser_get_cookies`, `browser_navigate`,
  `browser_wait_for`, `browser_list_tabs`, `browser_switch_tab`, `browser_eval`.
- **Native Messaging round-trip** — bun-workspaces TS monorepo with three
  packages (`@byob/shared` schemas, `@byob/bridge` Native Messaging host,
  `@byob/mcp-server` stdio MCP server) plus a WXT-built MV3 extension.
- **Per-user RSA key** — `byob install` auto-generates `~/.byob/extension-key.pem`
  on first run; `wxt.config.ts` reads it dynamically. Two byob installs on
  different machines get two different extension IDs.
- **One-command setup** — `byob install` does it all: key gen → extension build
  → NM manifest write → next-step instructions.
- **Multi-bridge support** — one `byob-bridge` process per Chrome profile, all
  registered in `~/.byob/bridges.json` with PID liveness check.
- **Management CLI** — `byob doctor / install / bridges / logs / uninstall`.

### Added — reliability

- **CDP attach 3× retry** with linear backoff (covers DevTools-toggle race).
- **Discarded-tab revival** — if Chrome GC'd a reused tab, reload + waitForLoad
  before attaching.
- **Special-URL pre-check** — catches `chrome://` / `devtools://` / `about://`
  active tabs before CDP attach throws an opaque error; reported as
  `url_forbidden` with an actionable hint.
- **chrome.power.requestKeepAwake('display')** wraps long-running operations
  via a refcounted helper so concurrent calls don't fight each other.
- **beforeunload guard** — installed during `browser_read` so SPAs can't yank
  the DOM out from under the scroll loop.
- **SPA priming + scrollHeight stability** — first-paint scroll + tracked
  scrollHeight stability fixes the "X.com / FB / new-Reddit returns zero
  chunks on round 1" failure mode.
- **bridgePost / bridgeGet timeouts** — undici Agent with explicit 10-min
  cap + clean `bridge_not_running` envelope when bridge is unreachable.
- **NM-protocol envelope strip** — bridge no longer leaks `type` / `requestId`
  fields into the HTTP response.
- **Handler `type` field collision fix** — dispatcher now spreads payload
  before NM-protocol fields so handlers can never shadow `type:'result'`
  (caught when `EvalOutput.type` collided and stalled the pending-request map).
- **Cookie sameSite enum** matches Chrome's lowercase `chrome.cookies` API
  rather than CDP's capitalized `Network.getCookies` form.
- **Focused-window tab placement** — new background tabs land in the user's
  current window (not a stray new one).

### Added — security

- **`browser_eval` is hidden by default**. Set `BYOB_ALLOW_EVAL=1` on the
  MCP server's environment to expose it.
- **URL blacklist** — chrome:/chrome-extension:/about:/devtools:/view-source:/
  file: protocols and major auth hostnames blocked by default.
- **Eval audit log** — every call appended to `~/.byob/eval-audit.log`.
- **Eval rate-limit** — 5 calls per minute per tab (extension-side).
- **Eval Chrome notification** — every call surfaces a system notification.
- **Socket file mode 0600**, `~/.byob/` directory mode 0700, `umask(0o077)`
  enforced in bridge process.

### Documented as deferred — v0.2

- Cancel/Abort propagation (mcp-client cancel → bridge → CDP detach)
- CDP fallback to `chrome.scripting.executeScript`
- `browser_download_images` separate tool (loopback HTTP for large payloads)
- Wake / sleep detection (1s tick, gap > 5s)
- Cross-frame iframe operation (`Page.getFrameTree` + executionContextId)
- Long-operation streaming progress (MCP `setStatus`)
- Container tree structured output
- Session-handle incremental chunk collection
- Chrome Web Store packaging
