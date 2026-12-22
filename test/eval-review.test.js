import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import {
  REPO_ROOT,
  generateReviewSheet,
  parseCsv,
  renderReviewMarkdown,
  validateAllFixtures,
  validateEvalFixture
} from "../scripts/eval-review.mjs";

const execFileAsync = promisify(execFile);

describe("eval-review: CSV parsing and schema validation", () => {
  it("parses quoted fields, escaped quotes, and CRLF line endings", () => {
    const csv = [
      "id,should_trigger,prompt",
      'quoted,true,"Review ""this"", please, carefully"',
      "neg,false,Explain this function"
    ].join("\r\n");

    const { cases } = validateEvalFixture(csv, "fixture.csv");
    assert.deepEqual(cases, [
      { id: "quoted", shouldTrigger: true, prompt: 'Review "this", please, carefully' },
      { id: "neg", shouldTrigger: false, prompt: "Explain this function" }
    ]);
  });

  it("parses optional skill-routing and task-success criteria", () => {
    const csv = [
      "id,should_trigger,prompt,expected_skills,success_criteria",
      'route,true,"Do a multi-step task",skill-orchestrator;security-review,"Complete and verify it"'
    ].join("\n");

    const { cases } = validateEvalFixture(csv, "routing.csv");
    assert.deepEqual(cases[0], {
      id: "route",
      shouldTrigger: true,
      prompt: "Do a multi-step task",
      expectedSkills: ["skill-orchestrator", "security-review"],
      successCriteria: "Complete and verify it"
    });
  });

  it("fails with an actionable error when required columns are missing", () => {
    assert.throws(
      () => validateEvalFixture("id,prompt\ncase_1,Do something\n", "broken.csv"),
      /broken\.csv: missing required column\(s\): should_trigger/
    );
  });

  it("fails with an actionable error when unexpected columns are present", () => {
    assert.throws(
      () => validateEvalFixture("id,should_trigger,prompt,score\ncase_1,true,Do it,1\n", "extra.csv"),
      /extra\.csv: unexpected column\(s\): score/
    );
  });

  it("fails on invalid should_trigger values, duplicate ids, and mismatched row widths", () => {
    assert.throws(
      () => validateEvalFixture("id,should_trigger,prompt\ncase_1,yes,Run check\n", "bad-bool.csv"),
      /bad-bool\.csv line 2 \(case_1\): "should_trigger" must be "true" or "false", got "yes"/
    );

    assert.throws(
      () =>
        validateEvalFixture(
          "id,should_trigger,prompt\ndup,true,First\ndup,false,Second\n",
          "dup.csv"
        ),
      /dup\.csv line 3: duplicate case id "dup"/
    );

    assert.throws(
      () => validateEvalFixture("id,should_trigger,prompt\ncase_1,true\n", "short.csv"),
      /short\.csv line 2: expected 3 columns/
    );
  });

  it("fails on unterminated quotes during CSV parsing", () => {
    assert.throws(
      () => parseCsv('id,should_trigger,prompt\na,true,"unclosed', "unterminated.csv"),
      /unterminated\.csv line 2: unterminated quoted field/
    );
  });
});

describe("eval-review: review sheet generation", () => {
  it("generates versioned Markdown and JSON review sheets with separate positive and negative cases", async () => {
    const root = await mkdtemp(join(tmpdir(), "codex-arsenal-eval-"));

    try {
      await mkdir(join(root, "evals"), { recursive: true });
      await mkdir(join(root, "skills", "demo-skill"), { recursive: true });
      await writeFile(
        join(root, "evals", "demo-skill.csv"),
        [
          "id,should_trigger,prompt",
          'pos_1,true,"Run the demo workflow with checks | verify"',
          'neg_1,false,"Fix a typo in README.md"'
        ].join("\n"),
        "utf8"
      );
      await writeFile(
        join(root, "skills", "demo-skill", "SKILL.md"),
        "---\nname: demo-skill\ndescription: Run the demo workflow carefully.\n---\n\n# Demo\n",
        "utf8"
      );

      const sheet = await generateReviewSheet({
        root,
        csvPath: "evals/demo-skill.csv",
        targetVersion: "codex-cli 0.99 / gpt-6.2-sol",
        now: new Date("2026-12-02T11:00:00Z")
      });

      assert.equal(sheet.automatedScore, false);
      assert.equal(sheet.skill, "demo-skill");
      assert.equal(sheet.targetVersion, "codex-cli 0.99 / gpt-6.2-sol");
      assert.equal(sheet.runDate, "2026-12-02");
      assert.match(sheet.revisions.fixture.sha256, /^[0-9a-f]{64}$/);
      assert.match(sheet.revisions.skill.sha256, /^[0-9a-f]{64}$/);
      assert.match(sheet.revisions.skill.descriptionSha256, /^[0-9a-f]{64}$/);
      assert.equal(sheet.revisions.skill.description, "Run the demo workflow carefully.");
      assert.equal(sheet.summary.totalCases, 2);
      assert.equal(sheet.summary.positiveCases, 1);
      assert.equal(sheet.summary.negativeCases, 1);
      assert.equal(sheet.positiveCases[0].observedActivation, null);
      assert.equal(sheet.positiveCases[0].notes, "");
      assert.deepEqual(sheet.positiveCases[0].expectedSkills, []);
      assert.equal(sheet.positiveCases[0].evidence, "");
      assert.equal(sheet.negativeCases[0].expectedActivation, false);

      const markdown = renderReviewMarkdown(sheet);
      assert.match(markdown, /not an automated model quality score/);
      assert.match(markdown, /codex-cli 0\.99 \/ gpt-6\.2-sol/);
      assert.match(markdown, /## Positive Cases \(Expected: Activate\)/);
      assert.match(markdown, /## Negative Cases \(Expected: Do Not Activate\)/);
      assert.ok(markdown.includes("| `pos_1` | activate; skills: — | Run the demo workflow with checks \\| verify | — |"));
      assert.ok(markdown.includes("| `neg_1` | do not activate; skills: — | Fix a typo in README.md | — |"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("validates all repository eval fixtures and writes JSON/Markdown sheets via CLI", async () => {
    const validated = await validateAllFixtures(REPO_ROOT);
    assert.ok(validated.length >= 3);

    const outDir = await mkdtemp(join(tmpdir(), "codex-arsenal-eval-cli-"));
    const jsonOut = join(outDir, "review.json");
    const scriptPath = new URL("../scripts/eval-review.mjs", import.meta.url).pathname;

    try {
      const { stdout: checkOut } = await execFileAsync(process.execPath, [scriptPath, "--check-all"]);
      assert.match(checkOut, /Validated \d+ eval fixture\(s\)/);

      await execFileAsync(process.execPath, [
        scriptPath,
        "evals/skill-orchestrator.csv",
        "--target",
        "gpt-6.2-sol",
        "--format",
        "json",
        "--out",
        jsonOut
      ]);

      const parsed = JSON.parse(await readFile(jsonOut, "utf8"));
      assert.equal(parsed.skill, "skill-orchestrator");
      assert.equal(parsed.targetVersion, "gpt-6.2-sol");
      assert.equal(parsed.automatedScore, false);
      assert.ok(parsed.positiveCases.length > 0);
      assert.ok(parsed.negativeCases.length > 0);
      assert.deepEqual(parsed.positiveCases[0].expectedSkills, ["skill-orchestrator"]);
      assert.match(parsed.positiveCases[0].successCriteria, /Plan covers API, migration, and UI/);

      await assert.rejects(
        execFileAsync(process.execPath, [
          scriptPath,
          "evals/skill-orchestrator.csv",
          "--format",
          "xml"
        ]),
        (error) => error.code === 1 && /Unsupported --format "xml"/.test(error.stderr)
      );
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });
});
