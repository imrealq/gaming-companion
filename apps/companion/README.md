# Companion overlay (`@gaming-companion/companion`)

An Electron overlay for Don't Starve Together. A global hotkey opens a question box over the game,
and the answer comes back as a craft, mob or generic card built only from the synced wiki
(Shared Wiki Core, `packages/core`). The model is Ollama Cloud, called with your own API key.

Full validation steps live in [quickstart.md](../../specs/002-companion-overlay/quickstart.md).
This file only covers how to run things.

## Run

```bash
pnpm install                                      # from the repo root
pnpm sync                                         # wiki data, once (spec 001)
pnpm companion                                     # build, then electron --ozone-platform=x11 .
```

DST cards show the wiki picture of each name on the card that is a wiki page (spec 006). Sync
stores the pictures in `wiki.db`, so they work offline; after upgrading, run `pnpm sync` once to
fill them.

Only one copy runs per user: starting the same version again shows the running overlay, and
starting another version quits the running copy and takes its place. Started without
`--ozone-platform=x11` (the AppImage, for example), the app relaunches itself in the background and
the terminal gets its prompt back at once; stop it with `pkill -f GamingCompanion`. Errors go to
`logs/companion.log` (see below). To watch Chromium's output, start the AppImage with
`--ozone-platform=x11`, which skips the relaunch.

The default hotkey is `CommandOrControl+Shift+Space` (Ctrl+Shift+Space on Linux). Esc or the
hotkey hides the overlay. **Pin** keeps a card on screen while the game takes every click outside it.
With an empty box, the overlay lists your last 10 questions (Arrow Down, then Enter, or a click);
a saved answer opens without a model call, and **Ask again** fetches a fresh one. **Clear history**
at the bottom of the list empties it. History lives in
`history.json` next to `settings.json`.

### Without a key: the scripted model

```bash
GC_SCRIPTED_MODEL=tests/fixtures/scripted-craft.json pnpm --filter @gaming-companion/companion start
```

`GC_SCRIPTED_MODEL` points at a JSON list of model turns
(`[{ "content"?: string, "tool_calls"?: [{ "name", "args" }] }]`). Every question replays the
whole list, so the overlay can be checked without Ollama Cloud. The key screen is skipped.

## API key

On first launch the key screen explains that your questions and wiki excerpts are sent to Ollama
Cloud. The key is checked with a one-token request, encrypted with Electron `safeStorage` and
saved in `settings.json` with mode `0600` only when Ollama Cloud accepts it, so a rejected key
never replaces a working one. It is never logged and never sent to the renderer.
The same screen has a game list. It holds only Don't Starve Together, selected by default, and
the choice is saved when setup finishes.

- On Linux a keyring is required (`gnome-keyring` or KWallet). If Electron falls back to
  `basic_text`, the app refuses to save the key.
- `OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion start` uses a key from the
  environment instead. It is never written to disk, and a key entered in the app replaces it for
  the rest of that run. This is also the easiest way to try an
  invalid key (quickstart section 3, step 7).

## `settings.json`

The file is in Electron `userData`, for example `~/.config/@gaming-companion/companion/settings.json`.
Logs go to `logs/companion.log` in the same directory.

| Field | Default | Env override |
|-------|---------|--------------|
| `answerModel` | `gemma4:31b` | `GC_ANSWER_MODEL` |
| `judgeModel` | `gpt-oss:120b` (evaluation only) | `GC_JUDGE_MODEL` |
| `hotkey` | `CommandOrControl+Shift+Space` | — |
| `apiKeyCiphertext` | absent | `OLLAMA_API_KEY` (plaintext, never stored) |
| `disclosureAccepted` | `false` | — |
| `game` | `dst` | — |

Edit `hotkey` and restart if the app reports that the hotkey is taken.

## Tests and evaluation

```bash
pnpm --filter @gaming-companion/companion test     # offline: scripted model, fixture wiki, no network
OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion eval run [--only <id,...>] [--prompt prompts/system.v1.txt]
pnpm --filter @gaming-companion/companion eval compare eval/runs/<a>.json eval/runs/<b>.json
OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion spike:tools [model ...]
```

`eval run` refuses to start (exit code 2) without a key, with a judge model equal to the answer
model, or without wiki data. Runs are saved in `eval/runs/`. Commit a run before and after every
prompt or model change.

## Package

```bash
pnpm companion:dist                                # release/GamingCompanion-<version>.AppImage
```

asar is turned off. sqlite-vec finds its `.so` with `require.resolve`, and SQLite cannot load an
extension from inside an asar archive. better-sqlite3 v13 is an N-API module, so the same binary
loads in Node (tests) and Electron, and no rebuild step is needed.

## Release

```bash
pnpm companion:release                         # bump, CHANGELOG, commit, tag (post-merge runs it for you)
pnpm companion:release --first-release         # the very first time: tag 0.1.0 without a bump
pnpm companion:release --release-as minor      # pick the level yourself
pnpm companion:release --dry-run               # show what would happen
```

`commit-and-tag-version` reads the Conventional Commits under `apps/companion` since the last
`companion-v*` tag, bumps `version` in `package.json`, writes `CHANGELOG.md`, commits
`chore(release): companion companion-vX.Y.Z` and creates the tag. Below 1.0, a breaking change bumps
the minor version and `feat` or `fix` bump the patch version; from 1.0, `!` bumps major, `feat`
minor and `fix` patch. Then run `pnpm companion:dist`: the AppImage name carries the version.
Pass options straight after the script name, without `--`: pnpm forwards a `--` and
`commit-and-tag-version` then ignores the options, so `-- --dry-run` makes a real release.

The husky `post-merge` hook runs `pnpm companion:release` after a merge into `main` that brings
commits under `apps/companion` since the last tag, so every such merge ends with a release commit
and tag. Squash merges skip it, since they make no commit; run the release yourself after
committing. Set `HUSKY=0` on the merge to skip the hook.

The overlay shows the version under the question box, and every launch writes `started vX.Y.Z` to
`logs/companion.log`, so a bug report can name the build.

## Limits

- **XWayland only.** The app runs Electron with `--ozone-platform=x11`. Started without that flag on
  Linux (the AppImage, for example), the main process relaunches itself once with it. Under native Wayland, always-on-top, click-through and
  focus return are unreliable.
- **Ubuntu 24.04 and later need an AppArmor profile.** Ubuntu blocks the user namespaces that the
  Chromium sandbox needs (`kernel.apparmor_restrict_unprivileged_userns = 1`), so Electron aborts
  with `The SUID sandbox helper binary was found, but is not configured correctly`. Allow them for
  this app, in the same form as Ubuntu's `/etc/apparmor.d/code`:

  ```bash
  sudo tee /etc/apparmor.d/gaming-companion-electron > /dev/null <<'EOF'
  abi <abi/5.0>,
  include <tunables/global>

  profile gaming-companion-electron @{HOME}/**/node_modules/.pnpm/electron@*/node_modules/electron/dist/electron flags=(unconfined) {
    userns,
    @{exec_path} mr,
  }

  profile gaming-companion-appimage /tmp/.mount_Gaming*/gaming-companion flags=(unconfined) {
    userns,
    @{exec_path} mr,
  }
  EOF
  sudo apparmor_parser -r /etc/apparmor.d/gaming-companion-electron
  ```

  Do not use `--no-sandbox`, and do not make `chrome-sandbox` setuid root: pnpm hard-links that file
  from its store.
- **No exclusive fullscreen.** Use borderless or windowed mode in the game.
- Tested on Ubuntu only. macOS needs `setVisibleOnAllWorkspaces` and may need the Accessibility
  permission. See research R2.
