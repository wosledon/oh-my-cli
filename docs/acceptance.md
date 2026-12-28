# Manual Acceptance Checklist

Use this checklist for changes that affect the TUI, Copilot configuration, installers, backups, or self-update. Automated tests remain required; this document covers behavior that needs a real terminal or target CLI.

## Test record

- Version / commit:
- Tester / date:
- OS and terminal:
- Installation method:
- Copilot CLI version (if applicable):

Use a temporary configuration directory or back up the real configuration first. Never record API keys, tokens, or unredacted configuration files in the results.

## 1. Terminal matrix

Run the core TUI smoke test in each available environment:

- [ ] Windows Terminal
- [ ] VS Code integrated terminal on Windows
- [ ] Windows conhost / PowerShell host
- [ ] macOS Terminal or iTerm2
- [ ] Linux GNOME Terminal, Konsole, or xterm

For each environment:

- [ ] `omc` opens and closes without a black screen or leftover alternate-screen state.
- [ ] Keyboard navigation, mouse clicks, wheel scrolling, and `PageUp` / `PageDown` work.
- [ ] Resizing does not corrupt the layout; below `80×18`, a clear resize prompt appears.
- [ ] `--lang zh` displays Chinese labels and actions without missing static messages.
- [ ] `--theme light`, `--theme high-contrast`, and `NO_COLOR=1` are readable.
- [ ] Screen-reader or keyboard-only navigation reaches all primary actions.

## 2. TUI configuration flow

- [ ] models.dev and manual sources both reach the correct form.
- [ ] Codex and Claude use single-model selection; other targets support the intended selection mode.
- [ ] Advanced fields scroll into view when focused.
- [ ] Leaving a dirty form asks for confirmation.
- [ ] Review shows capabilities, redacted file changes, and warnings.
- [ ] Review supports Changed only and collapsible file diffs with Show more/less.
- [ ] File diffs support `tab`, arrow keys, `enter`, and `m` without triggering Apply.
- [ ] Primary actions remain visible while scrolling, and the scroll position is shown.
- [ ] `ctrl+r` restores the current field and clears its error and dirty marker.
- [ ] Applying a model succeeds and shows the written files and optional backup ID.
- [ ] `?` opens help; `l` and `t` switch language and theme without restarting.
- [ ] Language and theme preferences persist across restarts and respect CLI/environment overrides.
- [ ] `d` sets a registered model as default and displays the default badge.
- [ ] `u` on the success page confirms and restores the pre-write backup.
- [ ] Multi-model apply shows completed/total progress and rolls back on failure.
- [ ] Editing a registered model preserves unspecified capabilities and credentials.
- [ ] Deleting a model or provider requires confirmation and refreshes the registered list.

## 3. Copilot custom reasoning effort

Add a manual Copilot model, then inspect `providers.json` and `settings.json` without exposing credentials:

- [ ] The model contains `capabilities.supports.reasoning_effort` with `low`, `medium`, `high`, `xhigh`, and `max`.
- [ ] `effortLevel` defaults to `low`, or to the level selected during configuration.
- [ ] Copilot CLI shows the reasoning effort selector for this model.
- [ ] All five levels are selectable in Copilot CLI.
- [ ] Changing the level affects the request behavior as expected by the provider.
- [ ] Restarting Copilot CLI preserves the selected level and model configuration.
- [ ] Re-saving an existing model does not remove unrelated capabilities.

## 4. Install, update, and recovery

- [ ] A clean install verifies SHA256 and starts successfully.
- [ ] `omc update --check` works without a GitHub token.
- [ ] GitHub API 403 or rate limiting falls back to the Release redirect.
- [ ] Self-update verifies the downloaded executable version before replacement.
- [ ] Optional attestation verification works when `OH_MY_CLI_VERIFY_ATTESTATION=1` and GitHub CLI is installed.
- [ ] A failed download or checksum leaves the current executable unchanged.
- [ ] Unix and Windows uninstall scripts remove only the intended binary.
- [ ] PATH modification can be skipped with `OMC_NO_MODIFY_PATH=1` or `-NoUpdatePath`.

## 5. Backup and restore

- [ ] Automatic backups are created when `OH_MY_CLI_BACKUP=1`.
- [ ] Backup directories and files are private to the current user.
- [ ] `omc backups prune --keep <n>` retains the requested number of backups.
- [ ] Restoring an existing file returns its exact previous contents.
- [ ] Restoring a backup removes files created after that backup.
- [ ] Invalid or tampered restore targets are rejected before any write.

## Result summary

Record pass/fail and issue links for each section. Attach only redacted logs and screenshots.
