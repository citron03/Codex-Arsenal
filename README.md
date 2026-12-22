# Codex-Arsenal

Practical, installable building blocks for OpenAI Codex: `AGENTS.md` guardrails,
project configs, skills, prompts, workflows, and plugin sketches copied directly
into your repository.

- **No runtime dependencies:** Node.js `>=18` built-ins only.
- **Safe by default:** Existing files are skipped unless you pass `--force`.
  Destinations stay confined inside the target directory and refuse symbolic
  links.
- **Preview before writing:** Pass `--dry-run` to inspect target paths and
  conflicts without creating directories or modifying files.

## Quick Start

Preview the default install in the current directory, then apply it:

```bash
npx codex-arsenal init --yes --dry-run
npx codex-arsenal init --yes
```

Expected result:

- `--dry-run` prints `would install AGENTS.md` (or `would skip AGENTS.md (already exists)` if one is already there) and writes nothing.
- `init --yes` copies `AGENTS.md` into the project root so Codex loads it automatically at session start. Existing files are preserved.

Browse every installable item, or target another folder:

```bash
npx codex-arsenal list
npx codex-arsenal get agents-md --dir ./my-project
```

On Windows or inside a directory named `codex-arsenal`, `npm exec` is the most
reliable invocation:

```bash
npm exec --yes --package=codex-arsenal@latest --call="codex-arsenal list"
```

## Common Recipes

### 1. Set up base project guardrails and Codex config

- **Goal:** Give Codex repository-level instructions and a starter project config.
- **Prerequisites:** A project directory and Node.js `>=18`.
- **Commands:**

```bash
npx codex-arsenal get agents-md config-codex --dry-run
npx codex-arsenal get agents-md config-codex
```

- **Expected result:** Creates `AGENTS.md` and `.codex/config.toml` (GPT-6.2 Sol,
  medium reasoning, on-request approvals, workspace-write sandbox) without
  overwriting any existing files. Codex reads `.codex/config.toml` only for
  trusted projects.

### 2. Review and verify agent-written changes

- **Goal:** Add focused review skills before merging agent-authored code or
  cross-cutting edits.
- **Prerequisites:** Base project setup; Codex scans `.agents/skills/` up to the
  repository root.
- **Commands:**

```bash
npx codex-arsenal get skill-verifying-agent-changes skill-change-impact-analysis
```

- **Expected result:** Installs both skills under `.agents/skills/` so Codex can
  discover and apply them when verifying diffs or tracing API/data impact.

### 3. Enable Obsidian session notes and article drafting

- **Goal:** Load project session notes at startup and draft end-of-session
  articles into an Obsidian vault when meaningful-work criteria pass.
- **Prerequisites:** An existing Obsidian vault directory (see
  [docs/obsidian-bridge.md](docs/obsidian-bridge.md) for vault configuration and
  Obsidian CLI setup).
- **Commands:**

```bash
npx codex-arsenal get agents-md option-obsidian-session-loop
```

- **Expected result:** Installs `AGENTS.md`, `.codex/session-config.json` (with
  `obsidian.enabled: false` until you set `obsidian.vaultPath`), prompt
  templates, and the `obsidian-session-loop` skill. If `AGENTS.md` already
  exists, merge the `Session Context` section from Codex-Arsenal's `AGENTS.md`.

### 4. Triage GitHub issues safely

- **Goal:** Enable issue discovery and triage with explicit per-action opt-ins.
- **Prerequisites:** Authenticated [GitHub CLI](https://cli.github.com/)
  (`gh auth login` / `gh auth status`) or `GH_TOKEN` in the environment.
- **Commands:**

```bash
npx codex-arsenal get option-github-issue-harness
```

- **Expected result:** Installs `.codex/github-harness.json` (discovery and
  triage enabled; assignment, labels, comments, and closing remain disabled until
  you opt in) and `.agents/skills/github-issue-harness/SKILL.md`.

### 5. Set up security-aware AI defaults and auditing

- **Goal:** Keep security guardrails active in every session and add a focused
  security audit skill for risky changes.
- **Prerequisites:** A trusted project directory and Node.js `>=18`.
- **Commands:**

```bash
npx codex-arsenal get agents-md config-codex skill-security-review
```

- **Expected result:** Installs `AGENTS.md` (secret, untrusted-input,
  dependency, and boundary defaults), `.codex/config.toml` (`workspace-write` +
  `on-request`), and `.agents/skills/security-review/SKILL.md`. See
  [docs/security-setup.md](docs/security-setup.md) for sandbox, MCP, and
  supply-chain practices.

## CLI

```bash
codex-arsenal init [--yes] [--force] [--dry-run] [--dir <path>]
codex-arsenal list
codex-arsenal get <id...> [--force] [--dry-run] [--dir <path>]
codex-arsenal doctor [--dir <path>]
codex-arsenal status [<id...>] [--diff] [--dir <path>]
codex-obsidian-bridge sync|open|reveal|draft [options]
```

- `init` opens an interactive selector; pass `--yes` to install defaults
  (`agents-md`) non-interactively.
- `list` prints all manifest entries grouped by category.
- `get` installs one or more manifest entries by ID (or legacy alias such as
  `codex-md`).
- `doctor` performs a read-only check of `AGENTS.md`, `.codex/config.toml`, and
  `.agents/skills/*/SKILL.md`; it never runs project commands or edits files.
- `status` compares installed manifest files with packaged versions and reports
  `up-to-date`, `modified`, `missing`, or `unsafe`; pass `--diff` for line-level
  changes. With no IDs, it checks the whole catalog and never writes files.
- `--force` overwrites existing regular files (symbolic links are still refused).
- `--dry-run` works with `get` and `init --yes`:
  - **What it inspects:** resolves selected manifest entries, validates path
    containment (and symlink safety when `--force` is set), checks whether each
    destination already exists on disk, and prints `would install`,
    `would skip (already exists)`, or `would overwrite (--force)`.
  - **What it does not inspect:** does not read or fetch source contents, does
    not compute a content diff, and creates no directories or files.
- `codex-obsidian-bridge` commands are documented in
  [docs/obsidian-bridge.md](docs/obsidian-bridge.md).
- `doctor` checks are documented in [docs/security-setup.md](docs/security-setup.md).
- `status` is documented in [docs/installation-status.md](docs/installation-status.md).

The package is published on npm as [`codex-arsenal`](https://www.npmjs.com/package/codex-arsenal).

## Catalog

[`lib/manifest.js`](lib/manifest.js) is the source of truth for all installable
items.

### Behavior Guidelines

| ID | Installs | Purpose |
| --- | --- | --- |
| `agents-md` | `AGENTS.md` | Project-local behavioral guardrails for Codex-style agents. |

Codex loads `AGENTS.md` automatically from the project root and nested
directories, closest file first. The previous id `codex-md` still resolves to
this item.

### Configs

| ID | Installs | Purpose |
| --- | --- | --- |
| `config-codex` | `.codex/config.toml` | GPT-6.2 Sol starter config with medium reasoning, on-request approvals, and workspace-write sandbox. |
| `config-session-bootstrap` | `.codex/session-config.json` | Session bootstrap and Obsidian bridge settings. |
| `config-vscode` | `.vscode/settings.json` | VS Code settings for agent-assisted development. |

### Add-ons

Opt-in bundles (`init --yes` installs only `agents-md`):

| ID | Installs | Purpose |
| --- | --- | --- |
| `option-plan-counterargument` | `.agents/skills/plan-counterargument/SKILL.md` | Challenge a proposed plan and revise it when the evidence falsifies it. |
| `option-token-efficient-execution` | `.agents/skills/token-efficient-execution/SKILL.md` | Conserve context and tool-output budget without skipping verification. |
| `option-obsidian-session-loop` | Obsidian config, prompts, skill, and bridge | Add session-note sync and meaningful-work article drafting in Obsidian. |
| `option-github-issue-harness` | `.codex/github-harness.json`, `.agents/skills/github-issue-harness/SKILL.md` | Triage GitHub issues and enable selected issue updates using GitHub CLI authentication. |

### Prompts

| ID | Installs | Purpose |
| --- | --- | --- |
| `prompt-session-bootstrap` | `prompts/session-bootstrap.md` | Session startup instructions for Codex. |
| `prompt-code-style` | `prompts/code-style.md` | Obsidian-backed code style note template. |
| `prompt-meaningful-work` | `prompts/meaningful-work.md` | Criteria and template for end-of-session articles. |
| `prompt-solo-dev` | `prompts/system-prompts/solo-dev.md` | Solo developer system prompt template. |

### Skills

| ID | Installs | Purpose |
| --- | --- | --- |
| `skill-debug-workflow` | `.agents/skills/debug-workflow/SKILL.md` | Reproduce, diagnose, test, and fix bugs systematically. |
| `skill-test-gen` | `.agents/skills/test-gen/SKILL.md` | Generate focused tests from behavior notes and function signatures. |
| `skill-publishing-npm-packages` | `.agents/skills/publishing-npm-packages/SKILL.md` | Prepare, troubleshoot, and automate npm releases with Trusted Publishing. |
| `skill-obsidian-session-loop` | `.agents/skills/obsidian-session-loop/SKILL.md` | Session startup, Obsidian sync, and end-of-session article drafting. |
| `skill-hermes-tweet` | `.agents/skills/hermes-tweet/SKILL.md` | Install, configure, and safely operate the Hermes Tweet plugin. |
| `skill-verifying-agent-changes` | `.agents/skills/verifying-agent-changes/SKILL.md` | Verify changes the agent wrote rather than you, without relying on how the session felt. |
| `skill-create-verification-skill` | `.agents/skills/create-verification-skill/SKILL.md` | Generate and execute a project-specific guide for proving real user-facing behavior. |
| `skill-change-impact-analysis` | `.agents/skills/change-impact-analysis/SKILL.md` | Trace consequential changes across consumers and verify critical safety assumptions. |
| `skill-decision-trail` | `.agents/skills/decision-trail/SKILL.md` | Keep a concise evidence-backed decision log for long-running or handoff-heavy work. |
| `skill-anti-ai-slop` | `.agents/skills/anti-ai-slop/SKILL.md` | Review and improve low-value, repetitive, unsupported, or generic output without flattening its voice. |
| `skill-orchestrator` | `.agents/skills/skill-orchestrator/SKILL.md` | Analyze multi-step requests, compose relevant skills into a plan, execute, and verify. |
| `skill-security-review` | `.agents/skills/security-review/SKILL.md` | Audit code, dependencies, configs, and agent or CI workflows for security risks. |

Skills install to `.agents/skills/<name>/SKILL.md`, where Codex discovers them
(this repository stores source files under `skills/`). Keep only relevant skills
installed so descriptions stay sharp for routing. See
[evals/README.md](evals/README.md) for the skill activation review workflow.

### Plugins

| ID | Installs | Purpose |
| --- | --- | --- |
| `plugin-context-window-compressor` | `plugins/context-window-compressor/` | Plugin sketch for compressing long agent context into concise handoff notes. |
| `plugin-obsidian-codex-bridge` | `plugins/obsidian-codex-bridge/` | Plugin sketch for syncing Codex notes and article drafts with Obsidian. |

Entries under `plugins/` are sketches, not installable Codex desktop plugins.
See [docs/codex-plugin-distribution.md](docs/codex-plugin-distribution.md) before
packaging one.

### Workflows

| ID | Installs | Purpose |
| --- | --- | --- |
| `workflow-solo-dev-loop` | `workflows/solo-dev-loop/` | A plan, code, test, commit loop for solo developers using agents. |

## Guides and Architecture

- [Security Setup Guide](docs/security-setup.md) — sandbox defaults, rules-file governance, MCP/supply-chain hygiene, and security review layers.
- [Obsidian Bridge Guide](docs/obsidian-bridge.md) — vault layout, `codex-obsidian-bridge` commands, official Obsidian CLI setup, and trust boundaries.
- [Design Principles](docs/design-principles.md) ([한국어](docs/ko/design-principles.md)) — architectural decisions, tradeoffs, and where they live in code.
- [Codex Plugin Distribution](docs/codex-plugin-distribution.md) — npm arsenal vs. Codex plugin packaging and hook eligibility.
- [Skill Evals](evals/README.md) — routing and task-outcome review sheets plus revision-pinned improvement records.
- [Deployment Guide](DEPLOYMENT_GUIDE.md) and [npm Publishing](docs/npm-publishing.md) — release checklist, `semantic-release`, and OIDC Trusted Publishing.
- [Maintainer Review Cadence](docs/maintainer-checklist.md) — Codex-release, monthly security, and quarterly documentation reviews.

## Development and Releases

```text
codex-arsenal/
  bin/                  CLI entrypoints (codex-arsenal, codex-obsidian-bridge)
  lib/                  manifest, installer, fetcher, safe-paths, obsidian-bridge
  configs/              starter Codex and editor configs
  prompts/              session notes and system prompt templates
  skills/               source skills (installed to .agents/skills/)
  evals/                skill activation review fixtures
  plugins/              plugin sketches
  workflows/            repeatable workflows
  references/           curated references
  examples/             before/after examples
  docs/                 design rationale and operational guides
  scripts/              invariant, eval-review, and release-preview checks
  test/                 Node test suite
```

Run local verification:

```bash
npm test
npm run check:invariants
npm run eval:check
npm run release:preview
npm pack --dry-run
```

Releases are automated on pushes to `main` via `semantic-release` using
[Conventional Commits](https://www.conventionalcommits.org/). Do not run
`npm version` or push tags by hand:

| Commit | Release |
| --- | --- |
| `fix:` / `perf:` | patch |
| `feat:` | minor |
| any type with `!` or a `BREAKING CHANGE:` footer | major |
| `docs:` `chore:` `ci:` `refactor:` `style:` `test:` `build:` | no release |

See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) and
[docs/npm-publishing.md](docs/npm-publishing.md) for the release checklist, local
dry-run command, and Trusted Publishing configuration.

### Adding a New Installable Item

1. Add the source file(s) under the matching top-level directory and register the
   item in [`lib/manifest.js`](lib/manifest.js).
2. Add its row to the matching [Catalog](#catalog) table in the same order as
   the manifest.
3. Run `npm run check:invariants`, `npm run eval:check`, `npm test`,
   `node bin/cli.js list`, and `npm pack --dry-run`.
4. Commit as `feat:` so the next push to `main` cuts a minor release.

## License

MIT
