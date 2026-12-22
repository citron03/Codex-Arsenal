# Maintainer Review Cadence

Use this checklist to catch compatibility and security drift that repository
tests cannot establish. Record the review date, relevant Codex/package versions,
findings, and follow-up issue in the release notes or a GitHub issue; do not
claim an external check was performed without recording its source.

## On Each Codex Release

- [ ] Check official Codex release notes and configuration documentation for
  changes to supported model names, `config.toml` keys/defaults, approvals,
  sandbox behavior, `AGENTS.md`, skill discovery, and plugin packaging/hooks.
- [ ] Verify the starter config and setup instructions against the installed
  Codex version; update the English and Korean design-principle documents when
  the architectural rationale or shipped capabilities change.
- [ ] Confirm the user-facing CLI still matches current Codex behavior and run
  the focused tests plus `npm run check:invariants`, `npm test`, and
  `npm pack --dry-run`.
- [ ] Note any unsupported or unverified compatibility claim rather than
  silently treating the previous release's behavior as current.

## Monthly Security and Dependency Review

- [ ] Review advisories affecting Node.js, npm, GitHub Actions, MCP servers, and
  agentic systems using the projects' official security channels.
- [ ] Check direct and transitive dependency status (`npm audit` and
  `npm outdated`); verify package identity, maintainer/source, and lockfile
  changes before adding or updating a dependency.
- [ ] Review every `.github/workflows/*.yml` change for least-privilege token
  permissions, third-party action provenance/version, secret exposure, and
  untrusted event data passed into shell commands. The invariant check is a
  narrow guard, not a substitute for this review.
- [ ] Run `npm run check:invariants`, `npm test`, `npm run eval:check`, and
  `npm pack --dry-run`; record any finding and its disposition.

## Quarterly Documentation and Sketch Review

- [ ] Compare the numbered principles in `docs/design-principles.md` and
  `docs/ko/design-principles.md`; sync item counts, recent security/evaluation
  additions, and any changed file paths.
- [ ] Review `plugins/` sketches against the current official plugin format and
  actual shipped capabilities. Apply the graduation/retirement criteria in
  each sketch README; either promote a tested, valuable plugin or retire its
  placeholder instead of letting it drift.
- [ ] Recheck user-facing compatibility instructions for Codex CLI and the
  official Obsidian CLI. Verify command names and setup steps against current
  official documentation before editing claims.
- [ ] Check README, deployment/security guides, links, and npm package contents
  for stale commands or feature descriptions; run the invariant and test suite.

## Review Record

For each completed pass, keep a short record with:

```text
date:
review type: Codex release | monthly security | quarterly docs
versions / sources checked:
findings and decisions:
follow-up issue or commit:
checks run:
```

This is a review prompt, not a claim that checks run automatically. If no
relevant upstream release or advisory was found, record where and when it was
checked.
