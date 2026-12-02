# Obsidian Bridge Guide

`codex-obsidian-bridge` connects project-local Codex session notes in
`.codex/session-config.json` to an existing Obsidian vault.

The bridge is built around two repeatable actions:

1. `sync` copies the session initializer, code-style, and meaningful-work notes
   into the configured vault.
2. `draft` writes a structured session article into the vault inbox when the
   configured meaningful-work criteria are met.

## Vault Setup

1. Install the Obsidian bundle and base guidance into your project:

   ```bash
   npx codex-arsenal get agents-md option-obsidian-session-loop
   ```

   If the project already has an `AGENTS.md`, the installer preserves it. Merge
   the `Session Context` section from Codex-Arsenal's `AGENTS.md` to enable
   startup note loading and end-of-task drafting guidance.

2. Edit `.codex/session-config.json`:
   - Set `obsidian.vaultPath` to an **existing** Obsidian vault directory.
   - Change `obsidian.enabled` to `true`.

   The bridge refuses to create a missing `vaultPath` directory so a typo never
   silently creates a second empty vault.

A minimal vault layout looks like this:

```text
Codex/
  Session-Initializer.md
  Code-Style.md
  Meaningful-Work.md
Inbox/
  Codex/
```

## Commands

```bash
codex-obsidian-bridge sync [--dir <path>] [--force]
codex-obsidian-bridge open [--dir <path>] [--file <path>]
codex-obsidian-bridge reveal [--dir <path>] [--file <path>]
codex-obsidian-bridge draft --title <text> --summary <text> [options]
```

Examples:

```bash
codex-obsidian-bridge sync --dir .
codex-obsidian-bridge open --dir . --file "Codex/Session-Initializer.md"
codex-obsidian-bridge reveal --dir . --file "Inbox/Codex/2026-06-11-refined-session-bootstrap.md"
codex-obsidian-bridge draft --dir . \
  --title "Refined session bootstrap" \
  --summary "Added an Obsidian bridge and session-level startup guidance." \
  --changes "added bridge CLI, added note templates" \
  --decisions "kept config file-based" \
  --verification "npm test" \
  --signals "new integration boundary, README update"
```

If `codex-obsidian-bridge` is not installed globally or in the project, run it
via `npm exec`:

```bash
npm exec --yes --package=codex-arsenal@latest \
  --call="codex-obsidian-bridge --help"
```

## Official Obsidian CLI vs. URI Fallback

The official Obsidian CLI is bundled with the current Obsidian installer:

1. Update Obsidian to a current installer.
2. Enable **Settings → General → Command line interface** and complete the
   registration prompt.
3. Restart your terminal and verify with `obsidian help`.

Do not install the unrelated npm package named `obsidian-cli`. See the
[official Obsidian CLI guide](https://obsidian.md/help/cli).

When `obsidian.launch.open` or `obsidian.launch.reveal` templates are
configured in `.codex/session-config.json`, `open` and `reveal` invoke that
command; otherwise they fall back to an `obsidian://` URI. Markdown `sync` and
`draft` write directly to the configured vault paths and do not require the CLI.

## How Session Integration and Trust Boundaries Work

- **Instruction loading, not a lifecycle hook:** `AGENTS.md` points Codex to
  `.codex/session-config.json` at startup using normal instruction loading. User
  and system instructions always take precedence. At task completion, Codex
  evaluates the meaningful-work criteria and runs `codex-obsidian-bridge draft`
  only when they pass and Obsidian is enabled; if drafting is skipped or fails,
  the final report should say so.
- **Long-running work:** Pair with the optional `skill-decision-trail` item to
  keep an evidence-backed decision record that can feed the end-of-session
  article without reconstructing decisions from memory.
- **Safety and trust:** Writes are lexically confined to `obsidian.vaultPath`,
  existing files are skipped unless `--force` is passed, and symbolic links are
  refused. However, `.codex/session-config.json` is executable input because
  `obsidian.launch` specifies a command and arguments, and `noteTargets` /
  `inboxPath` choose where writes land inside the vault. Run the bridge only
  against a `.codex/session-config.json` you trust.
