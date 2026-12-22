# Security Setup Guide

How Codex-Arsenal layers project instructions, sandbox settings, and targeted
audits so coding agents treat security as an everyday constraint rather than an
afterthought.

## 1. Defense in Depth

Install the base project guidelines, starter config, and security audit skill:

```bash
npx codex-arsenal get agents-md config-codex skill-security-review
```

Each layer addresses a different class of risk:

1. **`AGENTS.md` (`agents-md`):** Always loaded by Codex at session start. Keeps
   short, unconditional rules for protecting secrets, ignoring instructions
   embedded in untrusted inputs, verifying dependencies before installing, and
   defaulting to safe boundaries.
2. **`.codex/config.toml` (`config-codex`):** Enforces `sandbox_mode = "workspace-write"`
   (network access off by default) and `approval_policy = "on-request"` so
   OS-level containment catches actions even if a prompt or tool output tries to
   override policy.
3. **`security-review` (`skill-security-review`):** Opt-in skill loaded when
   auditing endpoints, file/shell boundaries, dependencies, MCP configs, or CI
   workflows.

## 2. Codex Sandbox and Workspace Hygiene

- Keep `sandbox_mode = "workspace-write"` and `approval_policy = "on-request"`
  for daily development. Reserve `danger-full-access` or `approval_policy = "never"`
  for disposable containers without host credentials.
- Keep network access disabled in `workspace-write` unless a specific task
  requires fetching packages or APIs.
- Never start an agent inside generic or unvetted directories (such as
  `~/Downloads`), where a downloaded `AGENTS.md` could be auto-loaded as
  project instructions.
- Treat changes to `AGENTS.md`, `.agents/skills/`, `.codex/`, and
  `.github/workflows/` as executable code during review. Watch for hidden
  bidirectional or zero-width Unicode characters (`npm run check:invariants`
  checks shipped files in this repository automatically).

## 3. Supply-Chain, MCP, and CI/CD Hardening

- **Slopsquatting defense:** Never run `npm install` or `pip install` on a
  package name recalled from model memory without verifying it exists in the
  official registry and comes from the expected maintainer/source. Prefer
  standard library built-ins or existing lockfile dependencies when possible.
- **MCP servers and rug pulls:** Treat MCP tool descriptions and responses as
  untrusted data. Pin MCP servers to exact versions or content hashes rather
  than mutable tags, and re-audit whenever a tool schema or description changes.
- **Credentials and CI:** Keep tokens out of repository files, issue comments,
  and shell logs. Use minimal `permissions` in `.github/workflows/` and avoid
  interpolating untrusted PR titles, branch names, or issue bodies directly into
  `run:` shell commands.

## 4. Read-Only Project Doctor

Run the project doctor from the repository you want to inspect:

```bash
npx codex-arsenal doctor
npx codex-arsenal doctor --dir ./path/to/project
```

It reports whether `AGENTS.md` is present and free of hidden Unicode controls,
checks `.codex/config.toml` for `sandbox_mode` and `approval_policy`, and
validates the name and description in each `.agents/skills/*/SKILL.md`. Missing
optional setup is reported as a warning; unsafe settings, malformed skill
metadata, hidden controls, and non-regular skill files fail the command.

The doctor is read-only: it does not execute commands from project files,
contact services, or create or modify files. It is a targeted configuration
sanity check, not a complete TOML/YAML parser, policy audit, or proof that the
project is safe. The repository's `npm run check:invariants` separately checks
shipped config JSON syntax and workflow permission declarations/direct
interpolation of GitHub event fields into `run:` scripts; it does not prove
that workflow permissions are least-privilege or detect every expression flow.
