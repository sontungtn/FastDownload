<div>
  <img src="./public/app-icon.png" alt="FastDownload" width="256" />
  <h1>FastDownload</h1>
  <p>Fast, simple, free downloads.</p>
</div>

[![GitHub release](https://img.shields.io/github/v/release/sontungtn/FastDownload.svg)](https://github.com/sontungtn/FastDownload/releases/latest) [![Downloads](https://img.shields.io/github/downloads/sontungtn/FastDownload/total.svg)](https://github.com/sontungtn/FastDownload/releases)

English | [Tiếng Việt](./README.vi.md)

FastDownload is a free download manager for Windows. It downloads files over
HTTP, HTTPS and FTP, as well as BitTorrent and magnet links, and it updates
itself from this repository's GitHub Releases.

Developed based on [Motrix](https://github.com/agalwood/Motrix) under the MIT
License.

## Download

Get the latest version from
[GitHub Releases](https://github.com/sontungtn/FastDownload/releases/latest).

| Your computer | File to download |
|---------------|------------------|
| Windows 10 or later, x64 (most computers) | `FastDownload-Setup-<version>.exe` |
| Windows 10 or later, ARM64 | `FastDownload-Setup-<version>-arm64.exe` |
| Without installing (extract and run) | `FastDownload-<version>-win.zip` or `FastDownload-<version>-win-arm64.zip` |

The installers and ZIP archives are **unsigned**, so Windows SmartScreen may
show “Windows protected your PC”. Choose **More info**, then **Run anyway**.
Download FastDownload only from this repository's Releases page.

macOS, Linux and 32-bit Windows packages are not provided.

## Updates

FastDownload checks this repository's Releases for new versions. To check
yourself, open **Settings → About** and choose **Check for updates**, then
**Download update**. FastDownload installs the new version when you confirm.

If FastDownload is installed for all users, Windows asks for administrator
permission during the update. Because the installer is unsigned, that prompt
shows “Unknown publisher”. Updating keeps your settings and download list.

Release notes for each version are in [`docs/release-notes`](./docs/release-notes).

## Screenshots

### Dashboard

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./screenshots/motrix-dashboard-en-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./screenshots/motrix-dashboard-en-light.webp">
  <img alt="FastDownload dashboard" src="./screenshots/motrix-dashboard-en-light.webp">
</picture>

### Downloads

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./screenshots/motrix-downloads-en-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./screenshots/motrix-downloads-en-light.webp">
  <img alt="FastDownload downloads list" src="./screenshots/motrix-downloads-en-light.webp">
</picture>

## Features

- Clean interface with light and dark themes
- HTTP, HTTPS, FTP, BitTorrent and magnet downloads, with per-file selection
  for torrents
- Tracker list management with automatic updates
- UPnP and NAT-PMP port mapping
- Upload and download speed limits with several speed modes
- Downloads restored after a restart
- Dashboard with transfer statistics and recent activity
- Notifications when downloads finish
- Plugins that run in a sandbox and only get the permissions you approve
- System tray icon and optional launch at startup
- English and Vietnamese interface
- Opens magnet links and `.torrent` files

## Build from source

Development requires Node.js 22 or later and the pnpm version named in the
`packageManager` field of `package.json`.

```bash
git clone https://github.com/sontungtn/FastDownload.git
cd FastDownload

pnpm install     # Install dependencies, the aria2 engine and native modules
pnpm start       # Run the app in development mode
pnpm test        # Run the unit tests
pnpm run lint    # Run Biome checks
pnpm build       # Build the production app
```

Windows installers are built and published by
[`.github/workflows/release.yml`](./.github/workflows/release.yml) when a
version tag is pushed. Release files are never uploaded by hand.

## Tech stack

| Area | Stack |
|------|-------|
| Desktop shell | Electron 45 |
| User interface | React 19, Tailwind CSS 4 and shadcn/ui |
| Language | TypeScript in strict mode |
| Build system | Vite 8 with separate main, preload, worker and renderer targets |
| Download engine | aria2, using the fork maintained by the Motrix project, bundled with the app |
| Storage | better-sqlite3 for download sessions |
| Plugin sandbox | QuickJS |
| Translations | i18next and react-i18next |
| Quality tools | Biome, Vitest and Playwright |

## License

FastDownload is released under the [MIT License](./LICENSE).

Copyright © 2018-present Dr_rOot and © 2026-present sontungtn.

See [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for third-party
licenses.
