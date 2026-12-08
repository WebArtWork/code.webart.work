/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'waw.code.agent',
  productName: 'waw Code',
  artifactName: 'wawCode-${version}-${os}-${arch}.${ext}',
  directories: {
    output: 'dist',
    buildResources: 'assets',
  },
  files: [
    'build/**/*',
    'app/**/*',
    'generated/**/*',
    // `assets` is also the electron-builder `buildResources` directory, whose
    // contents are NOT packaged by default. Include it explicitly so the
    // splash screen (and any other runtime assets) ship in the app.
    'assets/**/*',
    'package.json',
    // Platform runtime + plugins, prepared by `capacitor-electron vendor`.
    { from: 'vendor/node_modules', to: 'node_modules' },
  ],
  // Installers and update metadata (latest*.yml) go to GitHub Releases.
  // electron-updater reads the same settings from app-update.yml at runtime.
  // The release tag is `v` + the version in electron/package.json.
  publish: {
    provider: 'github',
    owner: 'WebArtWork',
    repo: 'code.webart.work',
    releaseType: 'release',
  },
  // Auto-update targets: NSIS on Windows, zip on macOS, AppImage on Linux.
  win: {
    target: ['nsis'],
  },
  nsis: {
    // A fixed name, so the site can link to releases/latest/download/wawCode-Setup.exe.
    artifactName: 'wawCode-Setup.exe',
    oneClick: true,
    perMachine: false,
  },
  mac: {
    target: ['dmg', 'zip'],
    category: 'public.app-category.developer-tools',
  },
  linux: {
    target: ['AppImage', 'deb'],
    category: 'Development',
    maintainer: 'WebArtWork',
  },
  // The deb lists electron-builder default dependencies plus the ones Electron loads at start
  // (ALSA and GBM): a server or minimal Ubuntu has no sound libraries, and the app would not start.
  // libasound2t64 is the Ubuntu 24.04 name.
  deb: {
    depends: [
      'libgtk-3-0',
      'libnotify4',
      'libnss3',
      'libxss1',
      'libxtst6',
      'xdg-utils',
      'libatspi2.0-0',
      'libuuid1',
      'libsecret-1-0',
      'libasound2t64 | libasound2',
      'libgbm1',
    ],
  },
};
