# Skill Evals

Keep a small activation set for each skill whose routing matters. Include direct
and indirect prompts that should trigger it, plus adjacent requests that should
not. These CSVs are review fixtures, not automated model-eval scores; run them
with the target Codex version when changing a skill's name, description, or
trigger boundary.

OpenAI's [skill evaluation guide](https://developers.openai.com/blog/eval-skills)
recommends starting with a small representative prompt set and inspecting both
activation and behavior before adding more elaborate graders.

## Fixture Schema

Each `evals/<skill-name>.csv` file must match `skills/<skill-name>/SKILL.md` and
declare these required columns (optional routing and task criteria can follow):

```text
id,should_trigger,prompt
```

- `id`: unique case identifier within the CSV.
- `should_trigger`: `true` for positive activation cases, `false` for negative adjacent cases.
- `prompt`: non-empty prompt text to test against the target Codex version.
- `expected_skills` (optional): semicolon-separated routing expectations for
  skill-composition reviews.
- `success_criteria` (optional): observable task-level criteria to check after
  the prompt runs; these are reviewed manually, not auto-graded.

Fixtures cover the high-routing verification and harness skills as well as the
core orchestration and review skills. Keep each set small and include adjacent
negative prompts so trigger precision is reviewed alongside recall. In
particular, distinguish an audit of agent-authored changes from ordinary code
explanation, consequential contract analysis from local edits, and configured
GitHub issue work from general Git questions.

Validate all fixture schemas and matching skill metadata locally (also run in CI
without invoking any model):

```bash
npm run eval:check
```

## Generate a Review Sheet

Validate a selected fixture and generate a versioned review sheet in Markdown
(default) or JSON:

```bash
npm run eval:review -- evals/skill-orchestrator.csv --target "codex-cli / gpt-6.2-sol"
npm run eval:review -- evals/skill-orchestrator.csv --target "codex-cli / gpt-6.2-sol" --format json --out ./tmp/skill-orchestrator-review.json
```

The generated sheet records:

- the target Codex or model version (`--target`);
- the run date and current git revision;
- the exact SHA-256 and commit revision of the fixture CSV, the `SKILL.md` file,
  and the skill frontmatter `description`;
- positive and negative cases separated into distinct sections with empty
  observed-result and reviewer-note fields.

No API credentials are required, and the script never calls a model or scores
responses automatically.

## Run, Record, Compare, and Interpret

1. **Generate the sheet** before testing so the skill description revision and
   fixture revision are locked in the header.
2. **Run each prompt** in a clean session of the target Codex version with the
   relevant skill(s) installed under `.agents/skills/`.
3. **Record observations** in the sheet:
   - Mark whether the skill actually activated (`activated` or `not activated`).
   - Record which skills were actually selected, whether task-level criteria
     passed, and the evidence that supports the outcome when those fields exist.
   - Record missed activations (expected `true`, observed `not activated`),
     false activations (expected `false`, observed `activated`), and any routing
     notes (for example, which competing skill fired instead).
4. **Compare runs across revisions** by saving dated sheets (or JSON outputs)
   and checking the `Skill Description Revision` hash alongside missed vs. false
   activation counts before and after editing `SKILL.md`.
5. **Interpret carefully**: passing a small fixture set confirms that the
   reviewed description behaved as expected on those boundary prompts for that
   Codex version; it is not a statistical benchmark or guarantee for unseen
   prompts.

## Turn Failures into Improvements

When a review shows a missed/false activation, wrong skill composition, or a
task-level failure, create a revision-pinned improvement record for that case:

```bash
npm run eval:review -- evals/skill-orchestrator.csv \
  --lesson skill_composition \
  --target "codex-cli / <model-version>" \
  --out evals/lessons/skill-orchestrator-skill-composition.md
```

The record captures the exact case prompt, expected route and success criteria,
Git revision, and baseline skill/fixture hashes. Fill in observed behavior and
evidence before diagnosing a cause. Keep confirmed observations separate from
hypotheses; then make one focused change to a skill, fixture, or tool/config and
write a falsifiable prediction. Link the regression case IDs, including a
nearby negative-routing case when applicable.

After the change, rerun the original case and regression set on the same target
when possible. Record candidate hashes, trial counts, task results, and evidence
in the before/after table. Keep the change only when evidence supports the
prediction without breaking adjacent cases; otherwise revise, revert, or mark
the result inconclusive. Do not present a manually reviewed record as an
automated score. Commit useful records with their associated fixture/skill
change, and omit private session content or credentials.
