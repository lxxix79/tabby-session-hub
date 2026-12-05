# Project Instructions for Antigravity / AI Coding Agents

## Overview
`tabby-session-hub` (**Session Hub**) is a Tabby terminal plugin written in TypeScript + Angular.
- **Package / Plugin Folder Name**: Must remain `tabby-session-hub` (`tabby-` prefix is required by Tabby's plugin loader).
- **UI Brand Name**: `Session Hub` (bilingual `zh` / `en`).

## Architecture
- `src/shims.d.ts`: Lightweight ambient TypeScript declarations for host-provided modules (`@angular/*`, `@ng-bootstrap/ng-bootstrap`, `rxjs`, `tabby-*`). Do NOT add `tabby-*` to `peerDependencies` in `package.json`, as that triggers Angular 15 ERESOLVE and Electron binary download hangs during `npm install`.
- `src/types.ts`: Configuration interfaces, defaults (`DEFAULT_HUB_CONFIG`), and `getSessionHubConfig()` helper under `config.store.sessionHub`.
- `src/i18n.ts`: Built-in Chinese (`zh`) and English (`en`) translation dictionary (`tr(lang, key)`).
- `src/importers.ts`: Zero-dependency parsers for Xshell (`.xts` ZIP archive via Node `zlib`, `.xsh` UTF-16LE/UTF-8, `Sessions` folder), MobaXterm (`.mxtsessions`), and SecureCRT (`.ini` & `.xml`).
- `src/session-logger.ts`: Streaming session logger supporting `clean` mode (resolves backspaces & strips ANSI CSI/OSC sequences) and `raw` mode.
- `src/session-automation.decorator.ts`: `TerminalDecorator` attaching dual-rail keep-alive (SSH protocol heartbeat + idle auto-type) and session logging to SSH tabs.
- `src/password-store.ts`: `SessionPasswordStore` wrapping Tabby's `PasswordStorageService` with profile normalization (`port: 22`, `user: 'root'`) and an encrypted local fallback store (Electron `safeStorage` or AES-256-GCM, `0o600`) when Vault/OS keychain is unavailable.
- `src/session-editor.modal.ts`: Flat 5-section session editor modal (Connection, Auth & Jump with `SessionPasswordStore`, Inline Port Forwarding, Keep-Alive, Session Log). Note: Always reassign `hubCfg.profileKeepAlive` and `hubCfg.profileLog` object references before `config.save()` so Tabby's `ConfigProxy` persists nested changes, and ensure `profile.id` is generated if missing.
- `src/import.modal.ts`: One-click migration modal with duplicate detection.
- `src/sidebar.component.ts`: Left-docked sidebar supporting Pinned / Auto-hide overlay mode, drag-resize, default-collapsed groups, double-click name to connect, and drag-selectable `user@host` text.
- `src/settings.component.ts`: Tabby Settings tab (`SettingsTabProvider`) with single-popup directory picker (`@electron/remote` dialog prioritized with `resolveExistingDir`).
- `src/index.ts`: Angular `NgModule` entry point mounting `SessionHubSidebarComponent` once `config.ready$` emits.

## Build, Deploy & Privacy Rules
- **Sensitive Info**: Never hardcode personal GitHub usernames, author names, or `NPM_TOKEN` into tracked files when `.env` is used. Keep `.env` out of Git (`.gitignore`) and out of npm tarballs (`package.json` `"files"`).
- **Commands**:
  - `npm run sync-env`: Syncs `GITHUB_USERNAME` and `PLUGIN_AUTHOR` from `.env` into `package.json` and `README.md`.
  - `npm run build`: Bundles `src/index.ts` into `dist/index.js` via Webpack.
  - `npm run deploy`: Builds and copies `package.json` + `dist/index.js` to the local Tabby plugins directory.
