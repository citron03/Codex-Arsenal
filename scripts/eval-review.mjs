#!/usr/bin/env node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { readOption } from "../lib/cli-options.js";

const execFileAsync = promisify(execFile);
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REQUIRED_COLUMNS = ["id", "should_trigger", "prompt"];
export const OPTIONAL_COLUMNS = ["expected_skills", "success_criteria"];

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function isoDateUtc(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * Parse RFC-4180 CSV text into rows of string fields, tracking the starting
 * 1-based line number of each row for actionable validation errors.
 */
export function parseCsv(text, sourceLabel = "eval fixture") {
  const normalized = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];

    if (inQuotes) {
      if (char === '"') {
        if (normalized[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (char === "\n") {
          line += 1;
        }
        field += char;
      }
      continue;
    }

    if (char === '"') {
      if (field.length > 0) {
        throw new Error(`${sourceLabel} line ${line}: unexpected quote inside unquoted field`);
      }
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }

    if (char === "\r" || char === "\n") {
      if (char === "\r" && normalized[index + 1] === "\n") {
        index += 1;
      }
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") {
        rows.push({ line: rowStartLine, fields: row });
      }
      row = [];
      line += 1;
      rowStartLine = line;
      continue;
    }

    field += char;
  }

  if (inQuotes) {
    throw new Error(`${sourceLabel} line ${rowStartLine}: unterminated quoted field`);
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push({ line: rowStartLine, fields: row });
  }

  return rows;
}

export function validateEvalFixture(csvText, sourceLabel = "eval fixture") {
  const rows = parseCsv(csvText, sourceLabel);
  if (!rows.length) {
    throw new Error(`${sourceLabel}: fixture is empty; expected header columns: ${REQUIRED_COLUMNS.join(", ")}`);
  }

  const header = rows[0].fields.map((col) => col.trim());
  const seenHeaders = new Set();
  for (const column of header) {
    if (!column) {
      throw new Error(`${sourceLabel}: header contains an empty column name; expected: ${REQUIRED_COLUMNS.join(", ")}`);
    }
    if (seenHeaders.has(column)) {
      throw new Error(`${sourceLabel}: duplicate column "${column}" in header`);
    }
    seenHeaders.add(column);
  }

  const missing = REQUIRED_COLUMNS.filter((column) => !seenHeaders.has(column));
  if (missing.length) {
    throw new Error(
      `${sourceLabel}: missing required column(s): ${missing.join(", ")}. Expected columns: ${REQUIRED_COLUMNS.join(", ")}`
    );
  }

  const allowedColumns = [...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS];
  const extra = header.filter((column) => !allowedColumns.includes(column));
  if (extra.length) {
    throw new Error(
      `${sourceLabel}: unexpected column(s): ${extra.join(", ")}. Allowed columns: ${allowedColumns.join(", ")}`
    );
  }

  const dataRows = rows.slice(1);
  if (!dataRows.length) {
    throw new Error(`${sourceLabel}: fixture has a header but no prompt rows`);
  }

  const indexOf = Object.fromEntries(header.map((name, index) => [name, index]));
  const seenIds = new Set();
  const cases = [];

  for (const entry of dataRows) {
    if (entry.fields.length !== header.length) {
      throw new Error(
        `${sourceLabel} line ${entry.line}: expected ${header.length} columns (${header.join(", ")}), got ${entry.fields.length}`
      );
    }

    const id = entry.fields[indexOf.id].trim();
    const rawTrigger = entry.fields[indexOf.should_trigger].trim();
    const prompt = entry.fields[indexOf.prompt].trim();

    if (!id) {
      throw new Error(`${sourceLabel} line ${entry.line}: "id" must be non-empty`);
    }
    if (seenIds.has(id)) {
      throw new Error(`${sourceLabel} line ${entry.line}: duplicate case id "${id}"`);
    }
    seenIds.add(id);

    if (rawTrigger !== "true" && rawTrigger !== "false") {
      throw new Error(
        `${sourceLabel} line ${entry.line} (${id}): "should_trigger" must be "true" or "false", got "${rawTrigger}"`
      );
    }

    if (!prompt) {
      throw new Error(`${sourceLabel} line ${entry.line} (${id}): "prompt" must be non-empty`);
    }

    const reviewCase = {
      id,
      shouldTrigger: rawTrigger === "true",
      prompt
    };
    if (indexOf.expected_skills !== undefined && entry.fields[indexOf.expected_skills].trim()) {
      reviewCase.expectedSkills = entry.fields[indexOf.expected_skills]
        .split(";")
        .map((skill) => skill.trim())
        .filter(Boolean);
      if (!reviewCase.expectedSkills.length) {
        throw new Error(`${sourceLabel} line ${entry.line} (${id}): "expected_skills" must contain skill names separated by semicolons`);
      }
    }
    if (indexOf.success_criteria !== undefined && entry.fields[indexOf.success_criteria].trim()) {
      reviewCase.successCriteria = entry.fields[indexOf.success_criteria].trim();
    }
    cases.push(reviewCase);
  }

  return { headers: header, cases };
}

export async function readSkillMetadata(root, skillName) {
  const skillRelPath = path.join("skills", skillName, "SKILL.md");
  const skillFullPath = path.join(root, skillRelPath);
  let contents;
  try {
    contents = await readFile(skillFullPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`Missing skill file for "${skillName}": expected ${skillRelPath}`);
    }
    throw error;
  }

  const frontmatter = contents.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!frontmatter) {
    throw new Error(`${skillRelPath} has no valid YAML frontmatter block`);
  }

  const nameMatch = frontmatter[1].match(/^name:\s*(.+?)\s*$/m);
  const descMatch = frontmatter[1].match(/^description:\s*(.*?)\s*$/m);
  if (!nameMatch || !nameMatch[1]) {
    throw new Error(`${skillRelPath} is missing frontmatter "name"`);
  }
  if (!descMatch || !descMatch[1]) {
    throw new Error(`${skillRelPath} is missing non-empty frontmatter "description"`);
  }

  return {
    name: nameMatch[1],
    path: skillRelPath.split(path.sep).join("/"),
    description: descMatch[1],
    sha256: sha256(contents),
    descriptionSha256: sha256(descMatch[1])
  };
}

async function gitInfo(root, relativePath = null) {
  try {
    const args = relativePath
      ? ["log", "-n", "1", "--format=%H", "--", relativePath]
      : ["rev-parse", "--short", "HEAD"];
    const { stdout: commitOut } = await execFileAsync("git", args, { cwd: root });
    const commit = commitOut.trim() || null;

    const statusArgs = relativePath
      ? ["status", "--porcelain", "--", relativePath]
      : ["status", "--porcelain"];
    const { stdout: statusOut } = await execFileAsync("git", statusArgs, { cwd: root });
    return { commit, dirty: statusOut.trim().length > 0 };
  } catch {
    return { commit: null, dirty: null };
  }
}

export async function generateReviewSheet({
  root = REPO_ROOT,
  csvPath,
  skillName,
  targetVersion = "TBD (specify --target <codex-or-model-version>)",
  now = new Date()
}) {
  const resolvedCsv = path.resolve(root, csvPath);
  const relativeCsv = path.relative(root, resolvedCsv).split(path.sep).join("/");
  const csvContent = await readFile(resolvedCsv, "utf8");
  const { cases } = validateEvalFixture(csvContent, relativeCsv || csvPath);

  const resolvedSkill = skillName || path.basename(resolvedCsv, ".csv");
  const skill = await readSkillMetadata(root, resolvedSkill);

  const [headInfo, fixtureGit, skillGit] = await Promise.all([
    gitInfo(root),
    gitInfo(root, relativeCsv),
    gitInfo(root, skill.path)
  ]);

  const positiveCases = cases
    .filter((entry) => entry.shouldTrigger)
    .map((entry) => ({
      id: entry.id,
      expectedActivation: true,
      prompt: entry.prompt,
      expectedSkills: entry.expectedSkills || [],
      observedActivation: null,
      outcome: null,
      observedSkills: [],
      successCriteria: entry.successCriteria || "",
      evidence: "",
      notes: ""
    }));

  const negativeCases = cases
    .filter((entry) => !entry.shouldTrigger)
    .map((entry) => ({
      id: entry.id,
      expectedActivation: false,
      prompt: entry.prompt,
      expectedSkills: entry.expectedSkills || [],
      observedActivation: null,
      outcome: null,
      observedSkills: [],
      successCriteria: entry.successCriteria || "",
      evidence: "",
      notes: ""
    }));

  return {
    schemaVersion: 1,
    kind: "skill-activation-review",
    automatedScore: false,
    note: "Manual review sheet generated from eval fixtures. Run prompts against the target Codex/model version and record observed activations and reviewer notes. Fixture counts are not an automated quality score.",
    skill: skill.name,
    targetVersion,
    runDate: isoDateUtc(now),
    generatedAt: now.toISOString(),
    revisions: {
      gitHead: headInfo.commit ? `${headInfo.commit}${headInfo.dirty ? " (dirty)" : ""}` : null,
      fixture: {
        path: relativeCsv,
        sha256: sha256(csvContent),
        lastCommit: fixtureGit.commit,
        dirty: fixtureGit.dirty
      },
      skill: {
        path: skill.path,
        sha256: skill.sha256,
        descriptionSha256: skill.descriptionSha256,
        description: skill.description,
        lastCommit: skillGit.commit,
        dirty: skillGit.dirty
      }
    },
    summary: {
      totalCases: cases.length,
      positiveCases: positiveCases.length,
      negativeCases: negativeCases.length
    },
    positiveCases,
    negativeCases
  };
}

export async function generateImprovementRecord({
  root = REPO_ROOT,
  csvPath,
  caseId,
  skillName,
  targetVersion,
  now = new Date()
}) {
  if (!targetVersion?.trim()) {
    throw new Error("An improvement record requires --target <codex-or-model-version>");
  }
  const resolvedCsv = path.resolve(root, csvPath);
  const relativeCsv = path.relative(root, resolvedCsv).split(path.sep).join("/");
  const csvContent = await readFile(resolvedCsv, "utf8");
  const { cases } = validateEvalFixture(csvContent, relativeCsv || csvPath);
  const evalCase = cases.find((entry) => entry.id === caseId);
  if (!evalCase) {
    throw new Error(`Unknown eval case "${caseId}" in ${relativeCsv}`);
  }

  const resolvedSkill = skillName || path.basename(resolvedCsv, ".csv");
  const skill = await readSkillMetadata(root, resolvedSkill);
  const headInfo = await gitInfo(root);
  const fixtureGit = await gitInfo(root, relativeCsv);
  const skillGit = await gitInfo(root, skill.path);
  const expectedSkills = evalCase.expectedSkills?.length ? evalCase.expectedSkills.join(", ") : "not specified";

  return [
    `# Skill Improvement Record: ${skill.name} / ${caseId}`,
    "",
    "Use this record only after a concrete failure or unexpected result. Separate observed facts from hypotheses; change the smallest relevant skill or fixture, then rerun this case and its nearby regression cases.",
    "",
    "## Baseline",
    "",
    `- Date: ${isoDateUtc(now)}`,
    `- Target Codex / model: ${targetVersion || "TBD"}`,
    `- Git HEAD: ${headInfo.commit ? `${headInfo.commit}${headInfo.dirty ? " (dirty)" : ""}` : "unavailable"}`,
    `- Skill: ${skill.path} (sha256:${skill.sha256})`,
    `- Eval fixture: ${relativeCsv} (sha256:${sha256(csvContent)})`,
    `- Skill last commit: ${skillGit.commit || "unavailable"}`,
    `- Fixture last commit: ${fixtureGit.commit || "unavailable"}`,
    `- Case ID: ${caseId}`,
    "",
    "## Case Contract",
    "",
    `- Expected activation: ${evalCase.shouldTrigger ? "yes" : "no"}`,
    `- Expected skills: ${expectedSkills}`,
    `- Success criteria: ${evalCase.successCriteria || "not specified"}`,
    "",
    "### Prompt",
    "",
    evalCase.prompt,
    "",
    "## Observed Failure",
    "",
    "- Failure type: [ ] missed activation  [ ] false activation  [ ] wrong skill composition  [ ] task criterion missed  [ ] verification not faithful  [ ] scope/authorization issue  [ ] other",
    "- Actual activation and selected skills:",
    "- Actual task outcome:",
    "- Evidence (trace, output, diff, or command result):",
    "- What is confirmed vs. still a hypothesis:",
    "",
    "## Smallest Proposed Change",
    "",
    "- Target: [ ] skill description  [ ] skill instructions  [ ] eval fixture  [ ] tool/config  [ ] other",
    "- Change:",
    "- Predicted behavior change (falsifiable):",
    "- Why this addresses the evidenced cause:",
    "- Possible regression or tradeoff:",
    "",
    "## Regression Set",
    "",
    "List existing or new case IDs that must be rerun, including at least one adjacent negative case if routing changed:",
    "- Case IDs:",
    "- New fixture cases added (if needed):",
    "",
    "## Before / After Evidence",
    "",
    "Use the same target version and task conditions where possible. For variable model behavior, record trial counts and results rather than selecting a favorable run.",
    "",
    "| Revision | Skill / fixture hashes | Trials | Routing result | Task criteria | Evidence |",
    "| --- | --- | --- | --- | --- | --- |",
    "| Baseline | recorded above | | | | |",
    "| Candidate | | | | | |",
    "",
    "## Decision",
    "",
    "- Outcome: [ ] keep  [ ] revise again  [ ] revert  [ ] inconclusive",
    "- Decision evidence:",
    "- Commit / follow-up record:",
    ""
  ].join("\n");
}

function escapeCell(value) {
  return String(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function formatRevisionLine(info) {
  const parts = [`\`${info.path}\``, `\`sha256:${info.sha256.slice(0, 12)}\``];
  if (info.lastCommit) {
    parts.push(`commit \`${info.lastCommit.slice(0, 12)}\``);
  }
  if (info.dirty === true) {
    parts.push("working tree modified");
  }
  return parts.join(" · ");
}

function renderCaseTable(cases, expectedLabel) {
  const lines = [
    "| ID | Expected route | Prompt | Success criteria | Observed activation / skills / outcome | Evidence and notes |",
    "| --- | --- | --- | --- | --- | --- |"
  ];
  for (const entry of cases) {
    const expectedSkills = entry.expectedSkills?.length ? entry.expectedSkills.join("; ") : "—";
    const expectedRoute = `${expectedLabel}; skills: ${expectedSkills}`;
    lines.push(
      `| \`${escapeCell(entry.id)}\` | ${escapeCell(expectedRoute)} | ${escapeCell(entry.prompt)} | ${escapeCell(entry.successCriteria || "—")} |  |  |`
    );
  }
  return lines.join("\n");
}

export function renderReviewMarkdown(sheet) {
  const lines = [
    `# Skill Activation Review: \`${sheet.skill}\``,
    "",
    "> Manual review fixture sheet — not an automated model quality score.",
    "> Execute each prompt with the target Codex/model version. Record activation, selected skills, task outcome, and concrete evidence; this is a manual review, not an automated score.",
    "",
    "## Run Metadata",
    "",
    `- **Target Codex / Model Version:** ${sheet.targetVersion}`,
    `- **Run Date:** ${sheet.runDate}`,
    `- **Git HEAD:** ${sheet.revisions.gitHead || "unavailable"}`,
    `- **Fixture Revision:** ${formatRevisionLine(sheet.revisions.fixture)}`,
    `- **Skill Revision:** ${formatRevisionLine(sheet.revisions.skill)}`,
    `- **Skill Description Revision:** \`sha256:${sheet.revisions.skill.descriptionSha256.slice(0, 12)}\``,
    `- **Skill Description:** \`${sheet.revisions.skill.description}\``,
    "",
    "## Summary Tally",
    "",
    `- **Total cases:** ${sheet.summary.totalCases} (${sheet.summary.positiveCases} positive, ${sheet.summary.negativeCases} negative)`,
    `- **Matched:** ___ / ${sheet.summary.totalCases}`,
    "- **Missed activations (false negatives):** ___",
    "- **False activations (false positives):** ___",
    "",
    "## Positive Cases (Expected: Activate)",
    "",
    sheet.positiveCases.length
      ? renderCaseTable(sheet.positiveCases, "activate")
      : "_No positive cases in fixture._",
    "",
    "## Negative Cases (Expected: Do Not Activate)",
    "",
    sheet.negativeCases.length
      ? renderCaseTable(sheet.negativeCases, "do not activate")
      : "_No negative cases in fixture._",
    ""
  ];
  return lines.join("\n");
}

export async function validateAllFixtures(root = REPO_ROOT) {
  const evalsDir = path.join(root, "evals");
  const entries = (await readdir(evalsDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".csv"))
    .map((entry) => entry.name)
    .sort();

  const results = [];
  for (const name of entries) {
    const relPath = path.join("evals", name);
    const csvText = await readFile(path.join(evalsDir, name), "utf8");
    const { cases } = validateEvalFixture(csvText, relPath);
    const skillName = path.basename(name, ".csv");
    await readSkillMetadata(root, skillName);
    const positive = cases.filter((entry) => entry.shouldTrigger).length;
    const negative = cases.length - positive;
    results.push({ file: relPath, skill: skillName, total: cases.length, positive, negative });
  }
  return results;
}

function printHelp() {
  console.log(`eval-review

Usage:
  node scripts/eval-review.mjs --check-all
  node scripts/eval-review.mjs --check <csv...>
  node scripts/eval-review.mjs <csv-path> [--target <version>] [--format md|json] [--skill <name>] [--out <path>]
  node scripts/eval-review.mjs <csv-path> --lesson <case-id> --target <version> --out <path.md> [--skill <name>]

Validates eval fixtures, generates manual review sheets, and scaffolds improvement records.
`);
}

function positionalArgs(args) {
  const result = [];
  const valueFlags = new Set(["--target", "--format", "--skill", "--out", "--lesson"]);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (valueFlags.has(arg)) {
      index += 1;
      continue;
    }
    if (arg.startsWith("-")) {
      continue;
    }
    result.push(arg);
  }
  return result;
}

async function main(argv) {
  if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
    printHelp();
    return;
  }

  if (argv.includes("--check-all")) {
    const results = await validateAllFixtures(REPO_ROOT);
    for (const item of results) {
      console.log(`ok  ${item.file} (${item.total} cases: ${item.positive} positive, ${item.negative} negative; skill: ${item.skill})`);
    }
    console.log(`\nValidated ${results.length} eval fixture(s).`);
    return;
  }

  if (argv.includes("--check")) {
    const files = positionalArgs(argv);
    if (!files.length) {
      throw new Error("--check requires at least one CSV path");
    }
    for (const file of files) {
      const resolved = path.resolve(REPO_ROOT, file);
      const csvText = await readFile(resolved, "utf8");
      const { cases } = validateEvalFixture(csvText, file);
      const positive = cases.filter((entry) => entry.shouldTrigger).length;
      console.log(`ok  ${file} (${cases.length} cases: ${positive} positive, ${cases.length - positive} negative)`);
    }
    return;
  }

  const [csvPath, ...rest] = positionalArgs(argv);
  if (!csvPath || rest.length > 0) {
    throw new Error("Provide a single eval CSV path, or pass --check-all / --check <csv...>");
  }

  const format = readOption(argv, "--format", "md").toLowerCase();
  if (format !== "md" && format !== "markdown" && format !== "json") {
    throw new Error(`Unsupported --format "${format}". Expected "md" or "json".`);
  }

  const targetVersion = readOption(argv, "--target");
  const skillName = readOption(argv, "--skill");
  const outPath = readOption(argv, "--out");
  const lessonCaseId = readOption(argv, "--lesson");

  if (lessonCaseId) {
    if (!outPath) {
      throw new Error("--lesson requires --out <path.md>");
    }
    if (!targetVersion) {
      throw new Error("--lesson requires --target <codex-or-model-version>");
    }
    const record = await generateImprovementRecord({
      root: REPO_ROOT,
      csvPath,
      caseId: lessonCaseId,
      skillName,
      targetVersion
    });
    const resolvedOut = path.resolve(REPO_ROOT, outPath);
    await mkdir(path.dirname(resolvedOut), { recursive: true });
    await writeFile(resolvedOut, record, "utf8");
    console.log(`Wrote improvement record to ${outPath}`);
    return;
  }

  const sheet = await generateReviewSheet({
    root: REPO_ROOT,
    csvPath,
    skillName,
    ...(targetVersion ? { targetVersion } : {})
  });

  const output = format === "json"
    ? `${JSON.stringify(sheet, null, 2)}\n`
    : renderReviewMarkdown(sheet);

  if (outPath) {
    const resolvedOut = path.resolve(REPO_ROOT, outPath);
    await mkdir(path.dirname(resolvedOut), { recursive: true });
    await writeFile(resolvedOut, output, "utf8");
    console.log(`Wrote review sheet to ${outPath}`);
    return;
  }

  process.stdout.write(output);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
