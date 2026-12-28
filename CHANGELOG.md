# Changelog

## 0.4.8 - 2026-12-28

### Added

- Keyboard navigation for Review diffs, including expand/collapse and Show more/less.
- Undo support on the success page with confirmation and backup restoration.
- Persistent language and theme preferences with CLI/environment overrides.
- A global help entry on every page and `ctrl+r` to reset the current field.
- Completed/total progress for asynchronous multi-model writes.
- More robust action-cursor handling and TTY test timing.

## 0.4.7 - 2026-12-28

### Added

- Sticky action bars and scroll-position indicators for long TUI pages.
- Dirty-field markers, inline validation, and Changed only review filtering.
- Collapsible file diffs with addition/removal counts and Show more/less controls.
- In-TUI help with live language and theme switching.
- Default-model badges and a `d` shortcut for setting a registered model as default.
- More compact registered-model previews and updated manual acceptance checks.

## 0.4.6 - 2026-12-28

### Fixed

- Self-update now falls back to GitHub Release redirects when the unauthenticated GitHub API is rate-limited with HTTP 403.

## 0.4.5 - 2026-12-28

### Fixed

- Copilot manual models now write every reasoning effort level (`low`, `medium`, `high`, `xhigh`, and `max`) while keeping the selected default effort.
- Release installers and self-update accept checksum filenames with or without a leading `./`.

## 0.4.4 - 2026-12-28

### Added

- Transactional writes with rollback, private configuration backups, retention pruning, and restore commands.
- Registered-model editing, unsaved-change protection, redacted Review diffs, warnings, and backup IDs in the TUI.
- Chinese TUI localization, light/high-contrast/no-color themes, and multi-size layout snapshots.
- Offline stale-cache fallback, deeper `doctor` checks, debug diagnostics, and small-terminal guidance.
- GitHub Artifact Attestation verification, update download limits, and executable health checks.
- Cross-platform CI, per-platform release smoke tests, workflow linting, and optional npm provenance publishing.
- Unix and Windows uninstall scripts and sandboxed install/upgrade/uninstall tests.

### Changed

- The npm package is now `@wosledon/oh-my-cli`; the command remains `omc`.
- Codex and Claude use single-model selection to avoid replacing the active model accidentally.
- Manual reasoning is opt-in and consistent across CLI and TUI.
- Pi, Step, Kimi, and Qwen updates preserve more existing model metadata.
- Self-update distinguishes standalone, global npm, project-local, and unknown installations.

### Security

- Upgraded Zod, tsup, and pkg dependencies; the dependency audit reports no known vulnerabilities.
- Limited models.dev response sizes and catalog counts.
- Restricted GitHub Token use to the official GitHub API origin.
- Hardened backup permissions and restore target validation.
