# Agent Guide: wawCode app (waw-code-app)

The **wawCode app** is the client of [wawCode](https://github.com/WebArtWork/waw-code-cli), the coding
agent for the Web Art Work and IT Kamianets frameworks. The developer runs `waw-code --serve` in the
folder to work on; the app connects to it and shows wawCode's projects and sessions and the chat with
tool calls and approvals. In the desktop app it is also wawCode's host: it installs `@wawjs/waw-code`
(and other catalog agents) on this computer and runs it, and installs Ollama with local models, with
[`@wawjs/ai-host`](https://github.com/IT-Kamianets/ai-host). No terminal needed.

It was started from the IT Kamianets AI Framework **Agent App** starter
([`ai-constructor-app`](https://github.com/IT-Kamianets/ai-constructor-app)), so its history begins
with the starter's commits, and starter releases are merged in (add the starter as a remote and merge
its `master`). The rest of this guide is the starter's, with wawCode's values and its desktop app.
Fixes every agent app needs go into the starter first, then come here.

- Repository: https://github.com/WebArtWork/code.webart.work, site https://code.webart.work; desktop releases at https://github.com/WebArtWork/code.webart.work/releases
- Agent: https://github.com/WebArtWork/waw-code-cli, published as `@wawjs/waw-code`
  (`waw-code --serve`: port 53012, this computer only, allows `http://localhost:4200`; more origins with
  `--cors <origins>` or `WAW_CODE_CORS_ORIGINS`, both comma-separated)
- Framework docs: https://ai.itkamianets.com/agents/waw-code

**The principle: agent work lives in the agent; the app only uses it through the agent API.** Sessions,
tools and approvals belong to wawCode. The account's own projects (a name and the ids of their sessions)
live in Firestore, so they can be made without an agent. The app shows them with the shared components of
[`@wawjs/ai-ngx`](https://github.com/IT-Kamianets/ai-ngx) on
[`@wawjs/ai-client`](https://github.com/IT-Kamianets/ai-client) and keeps only what is the user's:
the Google account, settings, saved agent addresses and projects (a project's repositories, organizations
and code reviews stay on the device).

Kind of project (App ITKP rules, `frameworks/app/AGENTS.md`): an **app** with **prerendered public
pages**. Built on the full [ngx-default](https://github.com/IT-Kamianets/ngx-default) template: the
landing, sign-in, device linking and not-found pages are prerendered with their SEO tags; every page behind the sign-in
renders in the browser only (`RenderMode.Client`, served from `index.csr.html`) and is `noindex`.

Status: 0.5.0 (desktop 0.5.0), on the Agent App starter 0.5.0, for `ai-api-schema` 0.2 (`@wawjs/ai-ngx` 0.1.2,
`@wawjs/ai-client` 0.1.1, `@wawjs/ai-host` 0.2.0). 0.5.0: Codex and Claude accounts of this computer with their usage limits (`@wawjs/waw-code-device`), an agent per project and for reviews, the project page with sessions, pull requests and issues in a second column, resizable columns. 0.4.9: the preview link moved to the details panel: type a port and the Wi-Fi address of this computer is built for you (electron/lan.ts). 0.4.8: the desktop startup screen waits up to 90 s for the chat, so the home page never shows while the agent starts. 0.4.7: a menu on each session (rename, pin, archive, delete; pin and archive stay on the device), a preview link in the sidebar for testing on a phone, the desktop app never shows the landing page, and a new version downloads by itself and offers a restart. 0.4.6: the desktop app waits for the local agent to start and answer (retry in start.service) and shows why it did not start. 0.4.5: the desktop app opens straight into a chat of this computer's agent (start.service) and uses the WebArtWork logo. 0.4.4: the app shell: a sidebar of sessions by project, a centered chat and a details panel. 0.4.3: the desktop app hides the download button and has a back button. 0.4.2: the packaged desktop app vendors the ai-host dist (electron/vendor-extra.cjs), so it starts. 0.4.1: the landing page downloads the Windows installer directly (fixed name wawCode-Setup.exe). 0.4.0: the web app on a server host (This server: host key sign-in, the
server's agents, the domain with its HTTPS certificate); remote launch: one account, several devices, through
Firestore (`docs/relay.md`); the desktop app sets up wawCode with Ollama and a model on this computer at the first
run. 0.3.0: the agent and the model of new sessions are
chosen in settings, and the desktop app hosts agents and local models (`/computer`). Web (https://code.webart.work) and desktop (Electron, `electron/`); the
Capacitor Android and iOS projects (`android/`, `ios/`) are generated but not released.

wawCode values: `appId: 'waw-code'`, `defaultAgentUrl: 'http://127.0.0.1:53012'`, name wawCode in
`company.json`, `index.html` and the landing page, domain `code.webart.work` in `CNAME` and `siteUrl`.
The dev agent (`npm run dev-agent`) listens on 53012 too.

## Use it

Desktop app: open **This computer**, install wawCode, and Ollama with a
downloaded model (also Ollama on another computer), then **Use**. Pick the model in Profile
and settings.

Own server (Ubuntu 24.04): `curl -fsSL https://raw.githubusercontent.com/IT-Kamianets/ai-host/master/server/setup.sh | sudo bash`
installs nginx, the `ai-host` service and this web app (from `gh-pages`). Open `http://<server IP>/computer`,
sign in with the host key it prints, install wawCode, set the address of an Ollama server, then connect the domain
in the Domain section (an A record first). Chats then run on the server at `/agents/waw-code`.

Web app: sign in with Google, add a device on the Devices page (linked from the profile) (the desktop app's **Connect to my
account**, or `waw-code-device link`), pick or create a project, start a session on the device and give
it a task. There is no form for an agent's address and token.

## Quick Reference

- Stack: Angular 22, TypeScript 6, Angular SSR (prerender), Tailwind CSS, SCSS, `@wawjs/ngx-core`,
  `ngx-translate`, `ngx-ui`, `ngx-default`, `@wawjs/ai-ngx`, `@wawjs/ai-client`, Firebase (Auth and
  Firestore)
- `npm start` (http://localhost:4200), `npm run build` (prerender plus `tools/seo/generate-static-seo.mjs`:
  output in `dist/app/browser` with `sitemap.xml` and `robots.txt`), `npm test` (Vitest, node),
  `npm run dev-agent` (a scripted agent for development)
- On Windows build from a `C:\...` path, like the other Angular repos.
- App identity: `src/data/company/company.json` (name, SEO title and description, `siteUrl`, social image,
  JSON-LD), `CNAME`, `src/index.html` (seed tags), `src/environments/environment.prod.ts` (`appId`,
  `defaultAgentUrl`, languages, Firebase web config), `src/assets/logo.png`, `favicon.png`,
  `images/seo/` (default and per-page share images, 1200 x 630)

## Pages

| Route | Page | Render | Guards |
|---|---|---|---|
| `/` | Landing: what the app does, how it works, Get started. | prerendered, indexed | none |
| `/auth` | Sign in with Google (Firebase Auth popup; in the desktop app, the system browser). Goes back to `?next=` after sign-in. | prerendered, `noindex` | signed out |
| `/devices` (`/connect`) | Reached from **Add a device** (`app-devices-section`, on the profile and on a personal project in the second column of Projects): the model for new sessions of a connected agent, each linked agent's sessions (**Sessions**), and the devices linked to the account, each with all its agents and their limits (`<app-machines>`). Without any device `<app-device-guide>` says what a device is and how to add one; later it opens with **Add a device** (or `?next=`). The guide has steps for Codex, Claude, Grok and the waw LLM models. In the desktop app, the agents running on this computer first (Use, no token to paste). There is no address and token form: addresses saved earlier are still listed (connect with this device's token or paste one, remove). | browser | signed in |
| `/desktop-auth` | Opened in the system browser by the desktop app: Google sign-in, then the tokens go back to the app's server on `127.0.0.1`. | prerendered, `noindex` | none |
| `/link-device` | Links a server without a browser to the account: Google sign-in, then a code (the Google ID token, one hour) to paste into `waw-code-device link` there. | prerendered, `noindex` | none |
| `/projects`, `/projects/org/:orgId`, `/projects/new-org`, `/projects/new`, `/projects/project/:projectId` | Organizations, then the account's own projects (Firestore, no agent needed), each section with a plus that opens its form in the second column. A clicked project opens there too, with pin, rename, delete (in an organization, its owner only) and **Open project**. An organization opens in a second column: its projects (shared with members, `/projects/new?org=<id>`), its members (the owner adds and removes them by email, a member can leave) and its devices (a member shares the local models of an own `waw-code-device`; the others use them in projects and reviews like an agent of a linked device, `feature/relay/relay.shared.ts`; Codex, Claude and Grok accounts are never shared or named). Without any device `<app-device-guide>` shows there; later **How to add a device** below the list opens it. With an agent connected, `<ai-projects>` (the agent's projects and sessions) shows below the list. | browser | signed in |
| `/project/:id` | `/project/:id` lists the project's sessions (plus starts one), open pull requests and issues (only with repositories, looked up each time the project opens) and repositories (plus opens `/project/:id/repository`), and pins the project. `/project/:id/repository` adds repositories: organizations and profiles added by name, one GitHub search across all of them (public, 20 newest), or a link for a private one. The organizations and profiles are kept on this device (`feature/github/`), the repositories in the project (`ProjectRepositoriesService`), so all members and devices see them; those an earlier version kept on the device are copied there once. `/project/:id/session` creates a session on the agent chosen for the project or the connected one and notes it on the project; when the chosen agent is on a device that is offline it says so and never takes another by itself; without one it offers the agents of the account's linked devices, and without any device the guide (`<app-device-guide>`). `/project/:id/remote/:deviceId/:sessionId` is a session on a linked device (`RemoteSessionComponent`). `/project/:id/session/:id` is the session itself (`SessionComponent`); `/project/:id/pull/:owner/:name/:number` is a pull request: its description, **Code review** (a session on the linked device or agent chosen for reviews that reads the diff, refuses every approval and is left out of the session lists, `feature/review/`; statuses: reviewing, no problems, changes needed, reviewed, failed, outdated) and the reviews on GitHub with their findings and replies (`github.reviews.ts`). `/project/:id/issue/:owner/:name/:number` is an issue with its progress (New, Planning, Ready, In progress, In review, Testing, Approved, Done; moved by hand for now, `feature/issues/`, also a badge in the list) and its comments. All of these open in the page's second column, which is not there without them, and a narrow screen shows one column at a time. The columns are half and half until the line between them is dragged; like the sidebar's width, the size stays on the device (`shared/resizer/`). The sidebar opens a project's sessions there too. Old `/profile/:id` links redirect. The sidebar shows up to 5 projects, or all the pinned ones when there are more (pins stay on the device). | browser | signed in |
| `/session/:id` | A session outside the account's projects. `<ai-chat>`: streamed replies, tool calls, approvals, Stop. | browser | signed in, connected |
| `/computer` | The agent host (`HostService.available()`): agents (install from the catalog or npm, start, stop, update, remove, provider, Ollama address, API keys, autostart, log). Desktop app: this computer, plus Ollama (install, start, downloaded and recommended models, downloads with progress). Server host: This server, signed in with the host key, plus the Domain section (connect, change or remove the domain; the server checks it and gets the certificate). The top bar links it when the host is available. | browser | signed in, or on a server host |
| `/profile` | Google account and sign out; theme and language (synced to the account). | browser | signed in |
| `/404`, `**` | Not found. | prerendered, `noindex` | none |

## Where things live

| Path | Contents |
|---|---|
| `src/app/feature/auth/` | Firebase loading (`firebase.ts`), `AuthService` (Google sign-in; nothing during prerender), `signedInGuard`, `signedOutGuard`, `desktop-google-auth.ts` (sign-in for the desktop app). |
| `src/app/feature/host/` | `HostService`: `@wawjs/ai-host` for the pages (agents, catalog, Ollama, domain, downloads, busy and error signals): the `AiHost` plugin in the desktop app, `HostServerClient` on a server host (`detectServerHost()` at start, the key in `localStorage` `<appId>.hostKey`); `available()` is false in a plain browser. |
| `src/app/feature/device/`, `electron/device.ts` | This computer as a device (`@wawjs/waw-code-device`, a global npm package that runs in the background): Codex and Claude accounts with sign-in, usage limits and removal, local models, the link to the account. Only in the desktop app, whose main process finds, installs and starts it and answers with a `desktop-device` event; the rest goes to the device's API on `127.0.0.1`. The built-in agent host stays as it was. |
| `src/app/feature/choice/` | `ProjectAgentsService`: the agent of each project's new sessions and of reviews (this device). `ChoiceService`: the agents to switch to (also the accounts of the device), the agent's models and the chosen model (per agent address, this device); `choice.utils.ts` (tested). |
| `electron/` | The desktop app on `@capawesome/capacitor-electron`: `main.ts` (window, Google sign-in in the system browser, auto-update), `capacitor.electron.config.ts` (window, CSP with `127.0.0.1`), `electron-builder.config.js` (installers, GitHub Releases). `capacitor sync` finds the `AiHost` plugin in the app's dependencies. |
| `src/app/feature/attach/`, `electron/attach.ts`, `electron/attach-preload.ts` | Attachments of a message: the plus button (files or photos, `Ctrl + U`; a folder), files and folders dropped on the window, and pasted screenshots, as cards above the text. Only in the desktop app, for wawCode of this computer and its Claude accounts (Claude Code opens the paths itself and asks first; Codex and Grok do not get attachments yet). The system dialog, or the preload script for a drop, gives full paths to the main process; the page gets them as a `desktop-attach` event. A sent message shows its photos and files above the text (`attach.sent.ts` replaces the plain lines the chat draws; pictures of a saved session are read again by path). When the message goes out it gets one line per attachment and ends with an `<attached>` block (`withPaths`) that wawCode's `src/attachments.ts` reads; keep the two in step. `AttachService.wrap()` adds the block and hides it in saved sessions. A wawCode without the `image.look` tool is too old: the menu asks to update it. Things without a file (screenshots, pictures from a browser) are saved in `<userData>/attachments`. |
| `src/app/feature/approval/approval-scroll.ts` | Scrolls the buttons of a new approval into view, once per approval (the chat of `@wawjs/ai-ngx` does not). A long command scrolls inside its card (`src/styles.scss`). |
| `src/app/feature/reply/` | Replies of agents without Markdown marks: `reply.model.ts` reads the text into blocks (pure, tested), `reply.view.ts` builds elements from them, never HTML from the text. `showReplies()` draws beside the plain text of `<ai-chat>`; `[appReply]` does it on the page of a session on another device. |
| `src/app/feature/settings/` | Theme and language per account: `settings.api.ts` (Firestore), `SettingsService` (applies the account's values, saves changes), `settings.utils.ts` (tested). |
| `src/app/feature/saved-agents/` | Agent addresses per account: `saved-agents.api.ts` (Firestore), `SavedAgentsService`, `saved-agents.utils.ts` (ids, normalizing, tested). |
| `src/app/feature/company/` | The company profile from `company.json` and the head tags and JSON-LD it writes (template code). |
| `src/app/shared/translate/` | The `tr` pipe: translates during prerender too (see Translations). |
| `src/app/pages/`, `src/app/layouts/` | One folder per page; the top bar and the footer of the public pages. |
| `src/app/app.routes.server.ts` | Which routes are prerendered and which render in the browser. |
| `src/server.ts`, `src/main.server.ts` | The template's SSR entry (prerender at build; `node dist/app/server/server.mjs` serves it). |
| `tools/seo/generate-static-seo.mjs` | Writes `sitemap.xml` (every prerendered page without `noindex`) and `robots.txt`. |
| `scripts/dev-agent.mjs` | A real `@wawjs/ai-core` agent with a scripted model, for development only. |
| `electron/`, `capacitor.config.ts`, `tools/electron/` | The desktop app (`@capawesome/capacitor-electron`): window, CSP, Google sign-in server (`google-auth.ts`), installers and auto-update. |
| `android/`, `ios/` | Capacitor projects for phones (generated; not released yet). |

## Data and security rules

- Firestore (the shared Web Art Work project, rules in the `webart.work` repository, `firestore.rules`):
  - `agentApps/{appId}/users/{uid}`: `theme` (`light` or `dark`), `language`, `updatedAt`.
  - `agentApps/{appId}/users/{uid}/agents/{agentId}`: `url`, `name`, `updatedAt`; `agentId` is a hash of
    the address (`savedAgentId`), so one address has one entry.
  - `agentApps/{appId}/users/{uid}/devices/{deviceId}` with `commands`, `sessions` and `sessions/{id}/log`: the remote launch relay (see `docs/relay.md`; rules in the `webart.work` repository, deployed).
  - Each Google account reads and writes only its own documents; the rules allow only these fields. A
    new field needs a rule change first.
  - `agentApps/{appId}/orgs/{orgId}`: `name`, `ownerUid`, `ownerEmail`, `members` (emails, the owner
    included), `createdAt`, `updatedAt`. Members read it; only the owner changes it, except that a member
    can leave. Under it, `projects/{id}` (`name`, `sessionIds`, `repositories`, `createdAt`, `updatedAt`) and
    `devices/{id}` (`name`, `agents`, `ownerUid`, `ownerEmail`, `updatedAt`) are for members.
  - `…/projects/{id}/issues/{owner~name~number}` (under the account or the organization): `state`,
    `updatedAt`. The app keeps the progress of an issue here, not on GitHub.
  - `agentApps/{appId}/users/{uid}/projects/{id}`: `name`, `agentUrl`, `sessionIds`, `repositories`, `createdAt`,
    `updatedAt` (`feature/projects/`). The rule requires a non-empty `agentUrl`, so a new project gets
    `defaultAgentUrl`.
- **Sessions belong to the agent** (`/v1/sessions`); the app keeps only their ids on a project. The agent's
  own projects (`/v1/projects`) stay on the agent.
- **The chosen model** is kept per agent address in this device's `localStorage` (`<appId>.models`); new
  sessions send it as `model`. The list comes from the agent, never from the app.
- **Agents on this computer** (desktop app) are installed under the app's user data folder (`ai-host`),
  listen on `127.0.0.1` only and allow the app's origin (`capacitor-electron://localhost`). Their tokens
  and API keys stay on this computer; the app gets tokens to connect and never reads keys back.
- **The agent token never leaves the device.** `AiAgentStore` keeps the one connection (address and
  token) in this device's `localStorage` (key `<appId>.connection`) and sends the token only to the
  agent. Saved addresses in Firestore never carry a token; on another device the user pastes it once.
- Build against the `ai-api-schema` contract through `@wawjs/ai-client` and `@wawjs/ai-ngx`, not against
  agent internals. A missing feature goes into the agent or the packages first, then here.
- Prerendered pages never touch Firebase, storage or the agent: `AuthService`, `SettingsService` and
  `SavedAgentsService` do nothing outside the browser.
- **On a server host** the site is served by nginx with `ai-host serve`: agents answer at `/agents/<name>` on the
  same origin (no CORS), and the host key signs in, because Google sign-in needs a domain Firebase knows.
  Over the plain-HTTP IP the key travels unencrypted: test only, then connect a domain.
- In a browser the agent must allow the app's origin: `waw-code --serve` allows `http://localhost:4200`;
  the site and the desktop app need `--cors https://code.webart.work,capacitor-electron://localhost` (or
  the same list in `WAW_CODE_CORS_ORIGINS`).

## Translations

English source text is the key; Ukrainian (default) is bundled in `src/i18n/ua.json` and merged with
`AI_NGX_UA` (the components' strings); `en.json` is empty. Both files are also served from `/i18n/`.
The `translate` directive of `@wawjs/ngx-translate` works in the browser only, so prerendered pages
(landing, auth, not found, top bar, footer) use the `tr` pipe (`{{ 'Text' | tr }}`) and are prerendered
in Ukrainian. SEO text (route titles in `app.routes.ts`, `company.json`, `index.html`) is written in
Ukrainian directly. `src/i18n/i18n.spec.ts` checks that every string has Ukrainian and that no file uses
the em dash.

## Startup screen

`index.html` covers a page with the startup screen when it was not prerendered (the app pages: the
prerender marks `<html data-prerendered>`), or when the saved language differs from the prerendered one.
It stays until Firebase reports the user (`provideStartupTask('auth')`) and the account's settings are
applied (`provideStartupTask('settings')`, at most 3 s), so guards never flash the sign-in page.

## Merging a starter release

1. `git remote add constructor https://github.com/IT-Kamianets/ai-constructor-app` (once), then
   `git fetch constructor` and `git merge constructor/master`.
2. Keep wawCode's identity in conflicts: `package.json` name, version and the `electron:*` scripts and
   Capacitor packages, `company.json`, `index.html`, `CNAME`, `environment.prod.ts` (`appId`,
   `defaultAgentUrl`), the landing text and its translations, the connect hint (`waw-code --serve`),
   `images/seo/`, port 53012 in `scripts/dev-agent.mjs`, this guide and `README.md`.
3. Keep the desktop sign-in (`desktop-auth` route, the desktop branch in `AuthService`).
4. `npm install`, `npm run build`, `npm test`, then check the landing, `/auth` and the connect page
   against `npm run dev-agent`.

## Desktop app

- `npm run electron:install` once (Electron and electron-builder in `electron/`), then
  `npm run electron:dev` (the dev server in Electron with live reload) or `npm run electron:run`.
- `npm run electron:pack` (or `:win`, `:mac`, `:linux`) builds installers in `electron/dist`;
  `.github/workflows/electron-release.yml` builds them on a `v*` tag matching `electron/package.json` and
  publishes a GitHub release that installed apps update from.
- Rebrand: `capacitor.config.ts` (`appId`, `appName`), `electron/electron-builder.config.js` (`appId`,
  `productName`, `artifactName`, `publish`), `electron/package.json`, `electron/assets/icon.png` (1024 x
  1024) and `splash.html`.
- Installing agents needs npm from Node.js 24 on the computer; the page says so when it is missing.

## Developing against an agent

`npm run dev-agent` starts `scripts/dev-agent.mjs` on `http://127.0.0.1:53012` with the token
`dev-token`, allowed from `http://localhost:4200` (`DEV_AGENT_PORT`, `DEV_AGENT_TOKEN`, `DEV_AGENT_CORS`
change them). It is `@wawjs/ai-core` with two demo tools and a scripted model, so projects, sessions,
streaming and approvals behave like a real agent; data lives in memory. A message with "note" asks for
approval to write; "fail" makes the tool fail. For real work run `waw-code --serve` (Claude, or
Ollama with `WAW_CODE_PROVIDER=ollama`).

## Package guidance

Read the `@wawjs` guides before changing code that uses them:

- `node_modules/@wawjs/ngx-default/ai/onboarding.md`, then `architecture.md`, `code-style.md`, `seo.md`
- `node_modules/@wawjs/ngx-core/AI.md`, `node_modules/@wawjs/ngx-translate/AI.md`,
  `node_modules/@wawjs/ngx-ui/AI.md`, `node_modules/@wawjs/ai-ngx/README.md`

Angular conventions from the template apply: standalone components, OnPush by default (never set it),
`@Service()` for root services, signals and `computed()`, Signal Forms, native control flow,
`inject()`, Tailwind first with theme tokens from `src/styles/_theme.scss`. Use `@wawjs/ngx-ui` pieces
(`button[wbutton]`, `<winput>`, `<wavatar>`); inside a form give every non-submit `wbutton`
`[disableSubmit]="true"`. Keep WCAG AA contrast in both themes, keyboard access, 44 px touch targets, and
check 375 px width (no horizontal scroll) and desktop.

## Known package gaps (worked around here)

- The `translate` directive of `@wawjs/ngx-translate` does nothing during prerender; the `tr` pipe is used
  on prerendered pages.

## Deploying

`.github/workflows/deploy.yml` builds on every push to `master` and publishes `dist/app/browser` to the
`gh-pages` branch once `CNAME` holds a real domain (it skips the `example.com` placeholder). It copies
`index.csr.html` to `404.html`, so deep links to the app pages work on GitHub Pages. Any static host
works the same way: prerendered pages as files, everything else answered by `index.csr.html`. Add the
domain to Firebase Auth authorized domains and to the agent's CORS origins. CI (`ci.yml`) builds and
tests every push. The site is https://code.webart.work.

The desktop app: bump `version` in `electron/package.json`, push a matching `v*` tag, and
`electron-release.yml` builds the installers for Windows, macOS and Linux and uploads them to the GitHub
release; installed apps update from it. It packages `dist/app/browser` (`npm run electron:sync`) and runs
at `capacitor-electron://localhost`. `build.yml` runs the Fastlane phone build on a self-hosted runner.

## Writing and commits

- Never use the em dash in any text: code, comments, docs, translations or commit messages.
- Conventional commit messages; no Co-Authored-By or other AI attribution.
