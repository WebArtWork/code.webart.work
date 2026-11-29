# Agent Guide: wawCode app (waw-code-app)

The **wawCode app** is the web client of [wawCode](https://github.com/WebArtWork/waw-code-cli), the
coding agent for the Web Art Work and IT Kamianets frameworks. The developer runs `waw-code --serve`
in the folder to work on; the app connects to it, keeps the developer's projects and sessions, and
shows the chat with tool calls and approvals.

It was started from the IT Kamianets AI Framework **Agent App** starter
([`ai-constructor-app`](https://github.com/IT-Kamianets/ai-constructor-app)), so its history begins
with the starter's commits and the rest of this guide is the starter's, with wawCode's values.
Fixes every agent app needs go into the starter first, then come here.

- Repository: https://github.com/WebArtWork/waw-code-app
- Agent: https://github.com/WebArtWork/waw-code-cli (`waw-code --serve`: port 53012, allows
  `http://localhost:4200`; more origins with `WAW_CODE_CORS_ORIGINS`)
- Framework docs: https://ai.itkamianets.com/agents/waw-code

Status: 0.1.0, on the starter 0.2.0. Web only; not deployed yet (no domain chosen). Not tried live
past the sign-in page.

wawCode values: `appId: 'waw-code'` (projects at `agentApps/waw-code/users/{uid}/projects`),
`defaultAgentUrl: 'http://127.0.0.1:53012'`, name wawCode in `company.json` and `index.html`. The
mock agent (`npm run mock-agent`) listens on 53012 too.

## Use it

1. In the repository or workspace to work on: `waw-code --serve`. It prints the address and token.
2. `npm start` here, open http://localhost:4200, sign in with Google, paste the address and token.
3. Create a project, start a session in it, and give wawCode a task.

## Quick Reference

- Stack: Angular 22, TypeScript 6, Tailwind CSS, SCSS, `@wawjs/ngx-core`, `ngx-translate`, `ngx-ui`,
  `ngx-default`, Firebase (Auth and Firestore)
- `npm start` (http://localhost:4200), `npm run build` (output in `dist/app/browser`), `npm test`
  (Vitest, node), `npm run mock-agent`
- App identity: `src/data/company/company.json` (name, description), `src/environments/environment.prod.ts`
  (`appId`, `defaultAgentUrl`, languages, Firebase web config), `src/index.html`, `src/assets/logo.png`

## Pages

| Route | Page | Guards |
|---|---|---|
| `/auth` | Sign in with Google (Firebase Auth popup). Goes back to `?next=` after sign-in. | signed out |
| `/connect` | Agent address and token, checked with `GET /v1/info`; shows the agent, model and tools. | signed in |
| `/projects` | The user's projects for the connected agent, with their sessions; new project, rename, delete, new session in a project, move a session between projects; sessions in no project are listed under "Not in a project". | signed in, connected |
| `/session/:id` | The chat: streamed replies, tool calls, approvals (Deny, Always for this session, Approve), Stop (or Esc), queued messages. | signed in, connected |
| `/profile` | Google account and sign out; theme and language; the agent connection and "forget token". | signed in |

`/` goes to `/projects`. The 0.1 addresses still work: `/sessions` redirects to `/projects`, and
`/sessions/:id` to `/session/:id`.

## Where things live

| Path | Contents |
|---|---|
| `src/app/feature/agent/` | `AgentClient` (typed HTTP and SSE client of the API), the SSE parser, schema checks (`validate.ts`), the transcript model, `AgentService` and `connectedGuard`. Framework-free and unit tested. |
| `src/app/feature/auth/` | Firebase loading (`firebase.ts`), `AuthService` (Google sign-in), `signedInGuard` and `signedOutGuard`. |
| `src/app/feature/projects/` | `ProjectsService` (Firestore, live), the `Project` type, `groupSessions` (tested). |
| `src/app/pages/` | One folder per page. |
| `src/app/layouts/topbar/` | The top bar: brand, Projects, the connected agent, language, theme, the account avatar. |
| `src/i18n/ua.json` | Ukrainian for every English source string. |
| `scripts/mock-agent.mjs` | A scripted agent for development. Never ship it or point users at it. |

## Data and security rules

- **Projects** are stored in the shared Web Art Work Firebase project at
  `agentApps/{appId}/users/{uid}/projects/{projectId}` with `name`, `agentUrl`, `sessionIds`,
  `createdAt`, `updatedAt`. The rules (in the `webart.work` repository, `firestore.rules`) let each
  Google account read and write only its own projects and check every field. A new field needs a rule
  change first.
- The agent API has no projects: a project is the app's grouping of session ids for one agent address.
  Deleting a project never deletes sessions; they show under "Not in a project".
- **The agent token never leaves the device.** It is stored in this device's `localStorage` (key
  `<appId>.connection`, wrapped in try/catch) and sent only to the agent. Never write it to Firestore
  or anywhere else.
- Build against the `ai-api-schema` contract, not against agent internals. Change the schema first,
  then `ai-core`, then this app.
- Keep privileged work out of the app: files, installation and editors run on the agent host only.
- Pairing and remote access are open security questions of the framework. The `ai-core` HTTP API
  listens on the agent's computer only by default; do not invent a pairing scheme as if it were final.
- In a browser the agent must allow the app's origin: `waw-code --serve` allows `http://localhost:4200`;
  a deployed app's origin goes into `WAW_CODE_CORS_ORIGINS`.

## Package guidance

Read the `@wawjs` guides before changing code that uses them:

- `node_modules/@wawjs/ngx-default/ai/onboarding.md`, then `architecture.md` and `code-style.md`
- `node_modules/@wawjs/ngx-core/AI.md`, `node_modules/@wawjs/ngx-translate/AI.md`,
  `node_modules/@wawjs/ngx-ui/AI.md`

Angular conventions from the template apply: standalone components, OnPush by default (never set it),
`@Service()` for root services, signals and `computed()`, Signal Forms (`@angular/forms/signals`),
native control flow, `inject()`, Tailwind first with theme tokens from `src/styles/_theme.scss`.

UI: use `@wawjs/ngx-ui` pieces (`button[wbutton]`, `<winput>`, `<wavatar>`, `ConfirmService`) before
one-off equivalents. `wbutton` is a submit button by default: inside a form, give every other button
`[disableSubmit]="true"`. Keep WCAG AA contrast in both themes, keyboard access, 44px touch targets
and phone width.

## Differences from the ngx-default template

- **No SSR or prerender**: there is nothing public to prerender behind a sign-in, and Capacitor and
  Electron need a plain browser build. `server.ts`, `main.server.ts`, `@angular/ssr`, Express and the
  SEO generator are removed. Pages are `noindex, nofollow`.
- **Startup screen on every start** (`data-startup="always"`): it waits for Firebase to report the
  signed-in user (`provideStartupTask('auth', ...)`), so guards never flash the sign-in page.
- **Translations** follow the AI site: English source text in templates, Ukrainian bundled as an
  object map in `src/i18n/ua.json` (`provideTranslate({ translations: { ua, en: {} } })`), languages
  `ua` (default) and `en`. Every new string gets its Ukrainian text in the same change.
- **Icons**: `@wawjs/ngx-ui` uses the "Material Icons" family; `styles.scss` serves it from the bundled
  `material-symbols-outlined.woff2`, so icons work offline.
- No footer and no landing page: the app opens on the projects page.

## Deploying

Not deployed yet. Any static host works: serve `dist/app/browser` with every unknown path answered by
`index.html` (on GitHub Pages copy `index.html` to `404.html`). Add the domain to Firebase Auth
authorized domains, and tell users to start `waw-code --serve` with `WAW_CODE_CORS_ORIGINS=<the app's origin>`
(or add the domain to the CLI's default origins).

## Next steps

- Sign in and try it end to end against `waw-code --serve` with Claude.
- Choose a domain and deploy; add it to the CLI's default origins.
- Capacitor (Android, iOS) and Electron (desktop, served from an `app://` protocol, not `file://`).
- Render Markdown in replies; show token usage from `done` events; session titles and deletion once
  the schema has them.
- Pairing (how an app gets the token) once the framework answers the security questions.

## Writing and commits

- Never use the em dash in any text: code, comments, docs or commit messages.
- Commit messages carry no Co-Authored-By or other AI attribution.
