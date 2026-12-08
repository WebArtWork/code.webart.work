# waw-code-app

The **wawCode app**: the client for [wawCode](https://github.com/WebArtWork/waw-code-cli), the coding
agent for the Web Art Work and IT Kamianets frameworks. Built from the Agent App starter of the
[IT Kamianets AI Framework](https://ai.itkamianets.com)
([`ai-constructor-app`](https://github.com/IT-Kamianets/ai-constructor-app)); its history begins with
the starter's commits, and starter updates are merged in.

> Status: **0.4.2**, on the Agent App starter 0.4: a prerendered landing page, Google sign-in, settings
> that follow the account, and the chat from [`@wawjs/ai-ngx`](https://github.com/IT-Kamianets/ai-ngx)
> against the [`ai-api-schema`](https://github.com/IT-Kamianets/ai-api-schema) 0.2 contract. On the web
> at https://code.webart.work and as a desktop app (Electron) that installs and runs wawCode and local
> models itself. See [AGENTS.md](AGENTS.md).

## Use it

**Desktop app**: open **This computer**, install wawCode, set its provider (Claude with an
`ANTHROPIC_API_KEY`, or Ollama: install it and download a model there, or point to Ollama on another
computer), then **Use**. Choose the model for new sessions in Profile and settings. Installing needs
[Node.js 24](https://nodejs.org) with npm on the computer.

**Web app, or wawCode from a terminal**:

1. Install wawCode (Node.js 24 or newer), then start it in the repository or workspace to work on:

   ```bash
   npm install -g @wawjs/waw-code
   waw-code --serve      # http://127.0.0.1:53012 and a token
   ```

2. Open https://code.webart.work or the desktop app, or run it locally:

   ```bash
   npm install
   npm start             # http://localhost:4200
   ```

3. Sign in with Google, paste the address and token, pick a project and start a session.

`waw-code --serve` allows `http://localhost:4200`. For the site and the desktop app, allow their origins
with `--cors` or `WAW_CODE_CORS_ORIGINS` (both take a comma-separated list):

```bash
waw-code --serve --cors https://code.webart.work,capacitor-electron://localhost
```

The token stays on your device. Theme, language and your agent addresses (never tokens) are saved to
your Google account; projects and sessions are kept by wawCode itself.

## What the app does

wawCode does the work and keeps the data; the app shows it.

- **Landing page**: public and prerendered with its SEO tags, sitemap and social image.
- **Sign in** with Google. Theme, language and your agent addresses follow you to every device.
- **Connect**: enter the wawCode address and the token it printed, or pick a saved address. The app calls
  `GET /v1/info` and shows the agent, its model and its tools.
- **Projects**: wawCode's projects and sessions. Create, rename and delete projects, start sessions,
  move sessions between projects.
- **Session**: send a task and watch the turn stream in: reply text, tool calls, results, and an approval
  card for tools that change something (Deny, Always for this session, Approve). Stop cancels the turn.
- **Profile and settings**: the Google account and sign out, theme, language, the agent to work with and
  the model new sessions run on (wawCode lists its provider's models).
- **This computer** (desktop app): install wawCode or other agents from the
  [catalog](https://ai.itkamianets.com/agents.json), run them, set their provider (Claude or Ollama, also
  Ollama on another computer), API keys and autostart; install Ollama and download the models that fit
  the computer. The agents run on this computer and answer only on it.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Dev server on http://localhost:4200. |
| `npm run build` | Production build: prerendered pages, the browser shell, `sitemap.xml` and `robots.txt` in `dist/app/browser`. |
| `npm test` | Unit tests: settings, saved addresses and model choice logic, translations (Vitest). |
| `npm run dev-agent` | A scripted development agent on `http://127.0.0.1:53012` (token `dev-token`), for UI work without a model. |
| `npm run electron:install` | Once: installs the desktop app's dependencies in `electron/`. |
| `npm run electron:dev` | `ng serve` in the desktop app with live reload. |
| `npm run electron:run` | The production build in the desktop app. |
| `npm run electron:pack` | Installer for the current OS in `electron/dist` (also `:win`, `:mac`, `:linux`; mac needs macOS). |

`npm run dev-agent` is a real `ai-core` agent with a scripted model: projects, sessions, streaming and
approvals work, and nothing needs a key. A message with "note" asks for approval; "fail" makes the tool
fail. Development only.

## Desktop app (Electron)

### Install on Ubuntu

```bash
# Node.js 24 with npm: the app installs agents such as wawCode with it
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs

# The newest wawCode desktop app (.deb); it updates itself from GitHub Releases
URL=$(curl -s https://api.github.com/repos/WebArtWork/code.webart.work/releases/latest | grep -o 'https://[^"]*linux-amd64.deb')
wget -O /tmp/wawcode.deb "$URL"
sudo apt install -y /tmp/wawcode.deb

# Optional: Ollama for local models (install it here; the app then downloads models)
curl -fsSL https://ollama.com/install.sh | sh
```

Then open **wawCode** from the applications menu. The app needs a desktop session; on a server
without a screen, run the agent itself (`npm i -g @wawjs/waw-code`, then `waw-code --serve`) and
connect to it from the app. Local models need RAM: about 1 GB for the smallest, 8 GB or more for
useful coding models. Windows (`.exe`) and macOS (`.dmg`) installers are on
the [releases page](https://github.com/WebArtWork/code.webart.work/releases).

Built with [`@capawesome/capacitor-electron`](https://capawesome.io/docs/sdks/capacitor/electron/) in
`electron/`. The packaged app runs at `capacitor-electron://localhost`. Agents it installs (This computer) already
allow that origin; a wawCode you start yourself needs `--cors capacitor-electron://localhost`
(`electron:dev` uses `http://localhost:4200`, allowed by default). The host is the `AiHost` plugin of
[`@wawjs/ai-host`](https://github.com/IT-Kamianets/ai-host), found by `capacitor sync`; agents and their
settings live in the app's user data folder (`ai-host`).

Releases and auto-update: bump `version` in `electron/package.json`, commit, then push a matching tag
(`git tag v0.1.1`, `git push origin v0.1.1`). `.github/workflows/electron-release.yml` builds Windows
(NSIS), macOS (dmg and zip) and Linux (AppImage and deb) and uploads them to the GitHub release.
Installed apps check that release on start and every 4 hours, download the update and install it on
quit. macOS auto-update only works for signed builds (see the secrets in the workflow).

Google sign-in in the desktop app opens the system browser on the app's `/desktop-auth` page, served by
the desktop app itself on `localhost`, and returns the Google account to it (`electron/google-auth.ts`).

## Deploy

Pushes to `master` publish `dist/app/browser` to the `gh-pages` branch for https://code.webart.work
(`.github/workflows/deploy.yml`; the domain is in `CNAME` and `siteUrl`). `404.html` is a copy of the
browser shell (`index.csr.html`), so deep links such as `/session/:id` work.

## License

MIT
