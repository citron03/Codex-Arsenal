# Design Principles

Why Codex-Arsenal is built the way it is.

This document records the decisions behind the project rather than its usage —
`README.md` covers that. Each principle states what was decided, why, **what it
cost**, and where it lives in the code. The costs are listed because a principle
without a price is usually a slogan.

A Korean translation is at [`docs/ko/design-principles.md`](./ko/design-principles.md).

---

## 1. Installable, not a list

Codex-Arsenal copies real files into real projects. It is not a curated list of
links.

**Why.** A list is read once and closed. A file that lands in a project root is
loaded by the agent on every session, shows up in code review, and gets edited
when it turns out to be wrong. The difference is not convenience — it is whether
the guidance is in the loop at all.

**What it cost.** Every item has to be a maintained file with a manifest entry
and a test, so adding content is far heavier than appending a bookmark. The
repository grows slowly on purpose. It also means the project owns the
correctness of what it installs: when the default install turned out to write a
filename Codex never loaded, that was a defect in this project, not a stale link
in someone else's list.

**Where.** Every top-level content directory: `prompts/`, `skills/`, `configs/`,
`workflows/`, `plugins/`.

## 2. One manifest is the source of truth

`lib/manifest.js` holds every installable item. `list`, `get`, and `init` are
all projections of that array — no second registry, no directory scanning.

**Why.** The alternative is a list in the README, a list in the CLI, and a set of
files on disk, which drift apart within a few commits. A single array means a new
item appears everywhere at once, and a test can assert that every declared source
file actually exists.

**What it cost.** Manual bookkeeping. Adding a file means editing the manifest by
hand, and forgetting to is a silent no-op. At the current scale this is
comfortable; at 40 or 50 items it will need generating from the directory tree,
and that change will not be free.

**Where.** `lib/manifest.js`, and the manifest suite in `test/manifest.test.js`
which walks every entry and calls `access()` on its `src`.

## 3. Never overwrite by default

Existing files are skipped. Overwriting requires `--force`, typed deliberately.

**Why.** The files this tool installs are exactly the files a user edits after
installing them. A guidance file that silently reverts to the packaged version on
the next `init` is worse than no tool at all, because the loss is quiet.

**What it cost.** The reverse surprise: after an item is improved upstream,
re-running `init` does nothing visible, and the user has to know `--force`
exists. The CLI mitigates this by printing `skipped ... (already exists; use
--force to overwrite)` for every skipped file rather than staying silent about
it.

**Where.** `installItems` in `lib/installer.js`; the same rule governs
`writeIfNeeded` in `lib/obsidian-bridge.js`.

## 4. An installer must not write outside its target

Every destination is resolved and rejected if it escapes the target directory,
before anything is read or written.

**Why.** The manifest is data that describes file destinations. Treating data as
trusted because it currently lives in this repository is how path traversal gets
shipped — a single `../` in a `dest` would otherwise write anywhere the process
can reach.

**What it cost.** Very little, which is the point: the check is a handful of
lines and runs once per file. It does forbid a legitimate-sounding case —
installing into a sibling directory — but `--dir` covers that intent explicitly.

The larger cost was learning the rule has to be applied everywhere, not written
once. The Obsidian bridge wrote to paths taken from `.codex/session-config.json`
with no containment check at all, so a repository-supplied config could place
files anywhere the process could reach. Containment is also lexical, so a
symbolic link planted at an allowed destination redirected an overwrite outside
the target. Both held for months behind a guard that looked complete.

There is a boundary this principle does not cover: `obsidian.launch` in that same
config names a command and arguments that the bridge executes. There is no shell,
so nothing is injectable, but a config file is executable input. Run the bridge
only against a config you trust.

**Where.** `lib/safe-paths.js`, applied by `lib/installer.js` and by all three
write paths in `lib/obsidian-bridge.js`, with tests that assert an escaping
destination and a planted symlink both fail without touching the file outside.

## 5. No runtime dependencies

The published package installs nothing. Node built-ins only; `semantic-release`
is the single devDependency.

**Why.** This is a tool people run through `npx` in someone else's project. Every
transitive dependency is a supply-chain surface and an install delay imposed on a
user who only wanted to copy a Markdown file.

**What it cost.** Code that a library would have handled correctly. `lib/fetcher.js`
is a hand-written HTTPS getter, and it followed redirects with no depth limit
until v0.7.3 — a redirect loop recursed until the stack overflowed instead of
raising an error. A dependency would have shipped that bound on day one. The
principle is still right for a package this small, but it is not free, and the
honest version of "zero dependencies" includes the bugs you now own.

**Where.** `package.json`, and `lib/fetcher.js` where `MAX_REDIRECTS` now caps it.

## 6. Read locally, fall back to the network

Item sources are read from the installed package first, and fetched from GitHub
raw only if the file is missing.

**Why.** A published package whose `files` list omits a source would otherwise be
broken for every user until a re-release. The fallback turns a packaging mistake
into a slower install instead of a failure.

**What it cost.** A safety net that can hide the thing it catches. A missing file
still works in testing, so the packaging bug survives. It also means an install
can quietly depend on the network and on `main` — which may hold content newer
than the version being installed. Verifying with `npm pack --dry-run` before
release is what keeps the net from being load-bearing.

**Where.** `readSourceFile` in `lib/installer.js`; `BASE_URL` in `lib/manifest.js`.

## 7. The path is part of the contract

Guidance ships as `AGENTS.md`, because that is the only instruction filename
Codex loads automatically, and skills install to `.agents/skills/<name>/SKILL.md`,
because that is where Codex looks for them.

**Why.** Content that is never read has no value however good it is. Until
v0.7.4 this project installed `CODEX.md`, which Codex does not auto-load, so the
flagship default install produced an inert file and nothing surfaced that. The
name was doing work that the contents could not do.

The same mistake was found twice more below the filename. Two skills shipped a
README and a prompt where the format requires `SKILL.md`, and every skill
installed into a plain `skills/` directory, which the documentation says is
never scanned. Three defects, one shape: content placed where the agent does not
look.

**What it cost.** A permanent alias. The manifest id is now `agents-md`, and
`codex-md` is kept as an alias so previously documented commands keep working —
carried indefinitely for the benefit of callers who may not exist. That was
judged cheaper than a breaking change to a published package.

It also splits source from destination. The repository keeps its skills under
`skills/` because that is a readable layout for people browsing it, while the
manifest installs them under `.agents/skills/`. One consequence is left
unresolved: Codex working in *this* repository does not discover these skills,
since the sources are not in a scanned directory. Duplicating them into
`.agents/skills/` would create exactly the drift this project keeps being bitten
by, so the gap stands.

**Where.** `AGENTS.md`; the `aliases` field and `findManifestItems` in
`lib/manifest.js`; the `dest` of every skill entry, asserted in
`test/manifest.test.js`.

## 8. The commit type is the release decision

Versions are never chosen by hand. `semantic-release` reads Conventional Commits
on `main` and derives the version, tag, notes, and npm publish from them.

**Why.** Manual versioning is a judgment call made while tired, at the end of the
work, by the person least able to be objective about it. Moving the decision into
the commit message moves it to the moment the change is actually understood.

**What it cost.** The commit message becomes load-bearing with no human
checkpoint after it. A real fix committed as `chore:` never reaches users, and a
`feat:` on a docs change publishes a needless minor version — both silently.
`package.json` also permanently reads `0.0.0-semantically-released`, since the
real version is set in CI and never committed back; it looks like a bug until you
know why.

**Where.** `.releaserc.json`, `.github/workflows/publish.yml`, and the commit
table in `README.md`.

## 9. Verify the rule, don't cite it

Where a claim can be tested cheaply, it gets tested — even when the general rule
already answers it.

**Why.** General rules are true in general. This repository carried both an
`.npmignore` and a `files` allowlist, and "`files` wins" makes deleting the
former look free. Stating the assertion first — *the tarball must be identical
either way* — and running `npm pack --dry-run` both ways turned a plausible
assumption into evidence that could go in the commit message.

**What it cost.** A round trip per claim, which does not pay for itself on
trivial changes. Worth spending when the change is hard to reverse or affects
what ships. The habit justified itself immediately: the follow-up claim written
into this repository's own example was wrong, and testing it against npm 10.9.2
caught it before release.

**Where.** `AGENTS.md` §3 and §6; the worked cases in `examples/README.md`.

## 10. Delegated work needs a different check

A change the agent wrote is verified differently from a change the developer
wrote, and the project ships that difference as a skill rather than leaving it to
habit.

**Why.** The signal people actually use to accept a diff is having understood the
change while writing it. When an agent writes it that signal is never produced,
and reading a finished diff manufactures a similar feeling on much thinner
evidence. Self-assessment does not cover the gap: in a randomized controlled
trial, experienced developers working on repositories they maintained estimated
afterwards that AI had made them 20% faster on tasks where it measurably slowed
them by 19%, and expert forecasters were wrong in the same direction. The
magnitude is contested and the tooling has moved; the roughly 39-point gap
between measured and perceived effect is the part that has not moved. So the
project does not let "it felt fine" close a review.

**What it cost.** A verification order — claims before code, blast radius before
style, behavior before a green suite — costs a round trip on every load-bearing
claim, and on small changes that is pure overhead; the skill says so rather than
pretending otherwise. It also puts the project in an awkward relationship with
its own history, since a substantial share of these commits were themselves
agent-written. That is the reason the check exists, not an argument against it.

**Where.** `skills/verifying-agent-changes/SKILL.md`, the trial and its caveats
in `references/README.md`, and the worked cases in `examples/README.md`. This
principle is principle 9 applied to a case where the temptation to skip it is
strongest.

## 11. A rule that matters is enforced, not documented

The consistency rules this document asserts are checked by `npm run
check:invariants` on every pull request, and again before publishing.

**Why.** Everything above is advisory. A person or an agent can read all of it
and still drift, and each invariant now checked had already been violated on a
branch and caught only because somebody happened to look: the README tables fell
out of order against the manifest, an id outgrew the column `codex-arsenal list`
pads to, a skill was renamed in one place and not the other, and renaming a
shipped file left links to chase across ten documents. A fifth was added after
the commit-type table turned out to promise a rule the release configuration did
not implement — in three documents, two of which stayed wrong after the first was
corrected. Attention is not a control. OpenAI's own Codex guidance makes the same point — pair the instruction
file with infrastructure that enforces it, so the rules hold without being
remembered.

**What it cost.** A checker is code, and code without tests rots into something
that passes everything — the failure mode this principle exists to prevent,
reintroduced one level up. So each check takes the root it inspects and is
exercised against fixtures that violate it. That roughly doubled the work of
adding the checker and left a second thing to maintain, since fixtures drift
from the shape of the real repository in their own way. The coverage is also
narrow by nature: it compares ids, names, and link targets, and cannot check a
claim made in prose, which is where the more interesting errors live. The stale
item count in principle 2, and the sentence in this paragraph that used to say
the checker had no tests, were both caught by reading rather than by the
checker.

**Where.** `scripts/check-invariants.mjs`, and the gates in
`.github/workflows/ci.yml` and `.github/workflows/publish.yml`.

The invariant suite also parses shipped JSON configs and checks workflow
permission declarations and direct interpolation of common untrusted GitHub
event fields into shell scripts. `codex-arsenal doctor` provides a separate,
read-only check of a consuming project's `AGENTS.md`, Codex sandbox settings,
skill metadata, and hidden Unicode controls. Neither check is a complete
security audit; both state the boundary of what they inspect.

## 12. Verification follows the user's surface

A project needs a repeatable way to exercise the behavior people actually use,
not only a list of unit-test commands. `create-verification-skill` inspects the
project and writes a local guide with launch, readiness, drive, evidence,
isolation, and cleanup instructions; it then runs one real feature through that
guide before calling it ready.

**Why.** A green test suite can still leave the main interface, a CLI path, or a
side effect unexercised. The repository already has a general skill for
reviewing agent-written changes; this one addresses a different gap: how to
drive a particular project and observe what a user would observe.

**What it cost.** The guide is another project-local artifact that can go stale
when commands, selectors, or features change. Generating it also costs a real
launch and one end-to-end check. Keep the first feature map small, update it with
behavior changes, and mark the guide as a draft when the app cannot be run
safely; do not generate a generic checklist just to claim coverage.

**Where.** `skills/create-verification-skill/SKILL.md`, installable through
`lib/manifest.js` as `skill-create-verification-skill`.

## 13. Long work needs a trail, not a transcript

For multi-phase or handoff-heavy work, `decision-trail` records consequential
choices, reasons, evidence, and outcomes. The Obsidian session loop can use that
checked record when drafting an article, instead of reconstructing decisions
from memory.

**Why.** A handoff needs to answer what changed, why, and what was actually
verified. A transcript or an exhaustive activity log makes those facts harder
to find; a short evidence pointer makes them reviewable. This complements the
Obsidian article, which is a readable summary rather than the source of truth
for each decision.

**What it cost.** Logging introduces overhead and can preserve sensitive
information longer than intended. It is therefore opt-in, append-only, and
limited to meaningful checkpoints; short tasks should leave no log. Logs stay
out of version control by default, and private data and credentials never
belong in them.

**Where.** `skills/decision-trail/SKILL.md`,
`skills/obsidian-session-loop/SKILL.md`, and `prompts/meaningful-work.md`.

## 14. Impact analysis should prove a critical assumption

`change-impact-analysis` is reserved for consequential changes that cross
contracts or consumers. It traces plausible downstream effects, selects the
most important safety assumptions, and tests those assumptions with the
cheapest meaningful execution.

**Why.** A list of callers is easy to produce and often misses the failure that
matters. The useful result is a grounded account of which consumer could break
and what evidence supports or weakens that risk.

**What it cost.** Tracing and testing every hypothetical interaction would
slow ordinary changes and create noise. The skill is deliberately scoped to
shared APIs, persisted formats, external integrations, and other broad changes;
it asks for a proportional check and permits an explicit unverified result.

**Where.** `skills/change-impact-analysis/SKILL.md`, installable through
`lib/manifest.js` as `skill-change-impact-analysis`.

## 15. Failures should become testable improvements

Skill routing and task outcomes are reviewed with small positive and negative
prompt fixtures. When a review finds a meaningful miss, the evaluator can
scaffold a revision-pinned record that separates observed evidence from a
hypothesis, names a falsifiable change, and tracks adjacent regression cases.

**Why.** A skill that sounds plausible is not evidence that it activates in the
right situations or that its workflow succeeds. Small boundary cases make
misrouting visible, while a pinned record keeps later changes tied to the case
that motivated them.

**What it cost.** Fixtures and manual review take maintenance and do not create
a statistical benchmark. Results are only evidence for the prompts, target
version, and observed trials; the project deliberately does not auto-score
model behavior or infer causality from one run.

**Where.** `evals/*.csv`, `scripts/eval-review.mjs`, and `evals/README.md`.

## 16. Instructions are defaults, not a script for every task

The shared `AGENTS.md` and skill descriptions should set clear boundaries and
completion expectations without prescribing every tool call. Skills stay
focused and opt-in; detailed procedures load only when their workflow applies.

**Why.** Current Codex models follow instructions more reliably, but every
always-loaded rule still competes for attention, and ambiguous or conflicting
guidance can make the agent stop unnecessarily. A short trigger description
also makes it easier to choose among the repository's growing skill set.

**What it cost.** Less scaffolding puts more weight on judgment and makes the
guidance less deterministic across models. Safety boundaries and evidence
requirements remain explicit where they matter; routine steps are left to the
agent, and behavior should be adjusted from observed failures rather than
preemptive boilerplate. The starter Codex config is a model-specific default,
not a promise that every user has access to that model. GPT-6.2 Sol is the
current starting point for most Codex work; demanding tasks may benefit from
Astra, and the model catalog changes over time.

**Where.** `AGENTS.md`, the `description` fields in `skills/*/SKILL.md`, and
`configs/codex/config.toml`.

---

## What this project is not

- **Not a framework.** It copies files. There is no runtime, no plugin loader,
  and no abstraction over the agent.
- **Not agent-agnostic.** It targets Codex specifically, down to the filename
  Codex loads. Portability across agents is not a goal.
- **Not a place for untested advice.** Content is expected to have been used on
  real work; `references/README.md` requires that a source was read, and
  `examples/README.md` requires a commit or run that a reader can inspect.
- **Not a productivity claim.** Nothing here asserts that working with an agent
  makes you faster. The evidence on that is contested and the project takes no
  position on it. The question it does address is whether the resulting work can
  be trusted, which is separate and answerable.
