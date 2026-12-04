# waw-code-app

The **wawCode app**: a web client for [wawCode](https://github.com/WebArtWork/waw-code-cli), the coding
agent for the Web Art Work and IT Kamianets frameworks. Built from the Agent App starter of the
[IT Kamianets AI Framework](https://ai.itkamianets.com) (`ai-constructor-app`).

> Status: **0.1.0**. Google sign-in, projects saved to the account, and a streaming chat with tool
> calls and approvals. On the web at https://code.webart.work and as a desktop app. See [AGENTS.md](AGENTS.md).

## Use it

1. Install wawCode ([waw-code-cli](https://github.com/WebArtWork/waw-code-cli)), then in the
   repository or workspace to work on:

   ```bash
   waw-code --serve      # http://127.0.0.1:53012 and a token
   ```

2. Open https://code.webart.work or the desktop app, or run it locally:

   ```bash
   npm install
   npm start             # http://localhost:4200
   ```

3. Sign in with Google, paste the address and token, create a project and start a session.

`waw-code --serve` allows `http://localhost:4200`. For the site and the desktop app, start it with
`WAW_CODE_CORS_ORIGINS=https://code.webart.work,capacitor-electron://localhost`. The token stays on your device; projects (names and
session ids) are saved to your Google account.

## Pages

| Page | What it does |
|---|---|
| Sign in | Google sign-in; required for everything else. |
| Connect | The wawCode address and token; shows the model and tools. |
| Projects | Your projects with their sessions: create, rename, delete, start a session, move sessions. |
| Session | The chat: replies, tool calls, approvals (Deny, Always for this session, Approve), Stop. |
| Profile | Account and sign out, theme, language, the wawCode connection. |

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Dev server on http://localhost:4200. |
| `npm run build` | Production build in `dist/app/browser`. |
| `npm test` | Unit tests (Vitest). |
| `npm run mock-agent` | A scripted agent on port 53012 (token `dev-token`) for UI work without a model. |
| `npm run electron:install` | Once: installs the desktop app's dependencies in `electron/`. |
| `npm run electron:dev` | `ng serve` in the desktop app with live reload. |
| `npm run electron:run` | The production build in the desktop app. |
| `npm run electron:pack` | Installer for the current OS in `electron/dist` (also `:win`, `:mac`, `:linux`; mac needs macOS). |

## Desktop app (Electron)

Built with [`@capawesome/capacitor-electron`](https://capawesome.io/docs/sdks/capacitor/electron/) in
`electron/`. The packaged app runs at `capacitor-electron://localhost`, so start the agent with
`WAW_CODE_CORS_ORIGINS=capacitor-electron://localhost` (`electron:dev` uses `http://localhost:4200`).

Releases and auto-update: bump `version` in `electron/package.json`, commit, then push a matching
tag (`git tag v0.1.1`, `git push origin v0.1.1`). `.github/workflows/electron-release.yml` builds
Windows (NSIS), macOS (dmg + zip) and Linux (AppImage + deb) and uploads them to the GitHub release.
Installed apps check that release on start and every 4 hours, download the update and install it on
quit. macOS auto-update only works for signed builds (see the secrets in the workflow).

Google sign-in in the desktop app opens the system browser on the app's `/desktop-auth` page, served
by the desktop app itself on `localhost`, and returns the Google account to it
(`electron/google-auth.ts`).

## Deploy

Pushes to `master` publish `dist/app/browser` to the `gh-pages` branch for https://code.webart.work
(`.github/workflows/deploy.yml`, needs the `SSH_PRIVATE_KEY` secret; the domain is in `CNAME`).
`404.html` is a copy of `index.html`, so deep links such as `/session/:id` work.

## License

MIT
