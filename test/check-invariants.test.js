import { mkdtemp, mkdir, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  checkIdsFitTheListColumn,
  checkConfigJson,
  checkNoHiddenControlChars,
  checkReleaseTablesAgree,
  checkReadmeMatchesManifest,
  checkRelativeLinksResolve,
  checkSkillNamesMatchDirectories,
  checkWorkflowSecurity
} from "../scripts/check-invariants.mjs";
import { inspectProject, printDoctorReport } from "../lib/doctor.js";

// A checker that cannot fail is indistinguishable from a checker that works, so
// every case below violates one invariant and asserts the report names it.
async function fixture(files) {
  const root = await mkdtemp(join(tmpdir(), "codex-arsenal-invariants-"));
  for (const [relative, contents] of Object.entries(files)) {
    const destination = join(root, relative);
    await mkdir(join(destination, ".."), { recursive: true });
    await writeFile(destination, contents, "utf8");
  }
  return root;
}

function readme(rows) {
  return ["# Fixture", "", "### Skills", "", "| ID | Purpose |", "| --- | --- |", ...rows, ""].join("\n");
}

const SKILLS = [
  { id: "skill-alpha", category: "Skills" },
  { id: "skill-beta", category: "Skills" }
];

describe("check-invariants: README matches the manifest", () => {
  it("passes when the tables agree in content and order", async () => {
    const root = await fixture({
      "README.md": readme(["| `skill-alpha` | a |", "| `skill-beta` | b |"])
    });

    try {
      const { failures } = await checkReadmeMatchesManifest(root, SKILLS);
      assert.deepEqual(failures, []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when the README lists the same items in a different order", async () => {
    const root = await fixture({
      "README.md": readme(["| `skill-beta` | b |", "| `skill-alpha` | a |"])
    });

    try {
      const { failures } = await checkReadmeMatchesManifest(root, SKILLS);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /"Skills" table does not match the manifest/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when a manifest item has no README row", async () => {
    const root = await fixture({ "README.md": readme(["| `skill-alpha` | a |"]) });

    try {
      const { failures } = await checkReadmeMatchesManifest(root, SKILLS);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /skill-beta/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when the README has no table for a declared category", async () => {
    const root = await fixture({ "README.md": "# Fixture\n" });

    try {
      const { failures } = await checkReadmeMatchesManifest(root, SKILLS);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /no "### Skills" table/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("ignores tables that are not inside a category heading", async () => {
    const root = await fixture({
      "README.md": [
        readme(["| `skill-alpha` | a |", "| `skill-beta` | b |"]),
        "## Publishing",
        "",
        "| Commit | Release |",
        "| --- | --- |",
        "| `chore` | none |",
        ""
      ].join("\n")
    });

    try {
      const { failures } = await checkReadmeMatchesManifest(root, SKILLS);
      assert.deepEqual(failures, []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("check-invariants: ids fit the list column", () => {
  it("passes when every id is within the column", () => {
    const { failures } = checkIdsFitTheListColumn(SKILLS, 32);
    assert.deepEqual(failures, []);
  });

  it("fails on an id wider than the column and reports both widths", () => {
    const { failures } = checkIdsFitTheListColumn([{ id: "x".repeat(33) }], 32);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /is 33 characters; the list column is 32/);
  });

  it("accepts an id exactly at the column width", () => {
    const { failures } = checkIdsFitTheListColumn([{ id: "x".repeat(32) }], 32);
    assert.deepEqual(failures, []);
  });
});

describe("check-invariants: skill names match directories", () => {
  it("passes when frontmatter agrees with the directory", async () => {
    const root = await fixture({ "skills/alpha/SKILL.md": "---\nname: alpha\ndescription: Run the alpha workflow.\n---\n" });

    try {
      const { failures } = await checkSkillNamesMatchDirectories(root);
      assert.deepEqual(failures, []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when the frontmatter name drifts from the directory", async () => {
    const root = await fixture({ "skills/alpha/SKILL.md": "---\nname: renamed\ndescription: Run the alpha workflow.\n---\n" });

    try {
      const { failures } = await checkSkillNamesMatchDirectories(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /declares name "renamed"/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when frontmatter has no name at all", async () => {
    const root = await fixture({ "skills/alpha/SKILL.md": "---\ndescription: x\n---\n" });

    try {
      const { failures } = await checkSkillNamesMatchDirectories(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /has no "name:"/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  // Two skills once shipped a README and a prompt instead, which placed them
  // outside this check rather than failing it.
  it("fails a skill directory that ships no SKILL.md", async () => {
    const root = await fixture({ "skills/legacy/README.md": "# legacy\n" });

    try {
      const { failures } = await checkSkillNamesMatchDirectories(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /skills\/legacy has no SKILL\.md/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when the skill name is not valid Agent Skills metadata", async () => {
    const root = await fixture({
      "skills/alpha/SKILL.md": "---\nname: Alpha Skill\ndescription: Run the alpha workflow.\n---\n"
    });

    try {
      const { failures } = await checkSkillNamesMatchDirectories(root);
      assert.equal(failures.length, 2);
      assert.match(failures[0], /declares name "Alpha Skill"/);
      assert.match(failures[1], /name must be 1-64 lowercase/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("requires a non-empty description within the standard limit", async () => {
    const root = await fixture({
      "skills/alpha/SKILL.md": `---\nname: alpha\ndescription: ${"x".repeat(1025)}\n---\n`
    });

    try {
      const { failures } = await checkSkillNamesMatchDirectories(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /description exceeds 1024 characters/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when the description is empty", async () => {
    const root = await fixture({
      "skills/alpha/SKILL.md": "---\nname: alpha\ndescription:\n---\n"
    });

    try {
      const { failures } = await checkSkillNamesMatchDirectories(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /no non-empty "description:"/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("check-invariants: release tables agree", () => {
  const table = [
    "| Commit | Release |",
    "| --- | --- |",
    "| `fix:` | patch |",
    "| `feat:` | minor |"
  ].join("\n");

  it("passes when every copy states the same table", async () => {
    const root = await fixture({ "a.md": `# a\n\n${table}\n`, "b.md": `# b\n\n${table}\n` });

    try {
      const { failures, detail } = await checkReleaseTablesAgree(root, ["a.md", "b.md"]);
      assert.deepEqual(failures, []);
      assert.match(detail, /2 copies agree/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when one copy states a different rule, and names the difference", async () => {
    const drifted = table.replace("| `feat:` | minor |", "| `feat:` | major |");
    const root = await fixture({ "a.md": `# a\n\n${table}\n`, "b.md": `# b\n\n${drifted}\n` });

    try {
      const { failures } = await checkReleaseTablesAgree(root, ["a.md", "b.md"]);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /b\.md states a different commit-type table from a\.md/);
      assert.match(failures[0], /minor/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when a document that should carry the table has none", async () => {
    const root = await fixture({ "a.md": `# a\n\n${table}\n`, "b.md": "# b\n\nno table here\n" });

    try {
      const { failures } = await checkReleaseTablesAgree(root, ["a.md", "b.md"]);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /b\.md has no "\| Commit \| Release \|" table/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("check-invariants: relative links resolve", () => {
  it("passes for a link to a file that exists", async () => {
    const root = await fixture({ "a.md": "[b](./b.md)\n", "b.md": "# b\n" });

    try {
      const { failures } = await checkRelativeLinksResolve(root);
      assert.deepEqual(failures, []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails for a link to a file that does not exist", async () => {
    const root = await fixture({ "a.md": "[gone](./gone.md)\n" });

    try {
      const { failures } = await checkRelativeLinksResolve(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /links to ".\/gone.md", which does not exist/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("checks a link that carries a title rather than skipping it", async () => {
    const root = await fixture({ "a.md": '[gone](./gone.md "Title")\n' });

    try {
      const { failures } = await checkRelativeLinksResolve(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /\.\/gone\.md/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("resolves a link that carries an anchor", async () => {
    const root = await fixture({ "a.md": "[b](./b.md#section)\n", "b.md": "# b\n" });

    try {
      const { failures } = await checkRelativeLinksResolve(root);
      assert.deepEqual(failures, []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("ignores absolute and anchor-only links", async () => {
    const root = await fixture({
      "a.md": "[x](https://example.test/none) [y](#local) [z](mailto:a@b.test)\n"
    });

    try {
      const { failures, detail } = await checkRelativeLinksResolve(root);
      assert.deepEqual(failures, []);
      assert.match(detail, /0 relative link/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("check-invariants: no hidden Unicode control characters", () => {
  it("passes on normal ASCII and UTF-8 prose including Korean text", async () => {
    const root = await fixture({
      "AGENTS.md": "# Guardrails\n\n보안 규칙 준수\n",
      "config.json": '{"ok": true}\n'
    });

    try {
      const { failures, detail } = await checkNoHiddenControlChars(root);
      assert.deepEqual(failures, []);
      assert.match(detail, /2 text file\(s\) clean/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("flags bidi overrides, zero-width chars, mid-file BOM, and Unicode tag chars", async () => {
    const bidi = String.fromCodePoint(0x202e);
    const zwsp = String.fromCodePoint(0x200b);
    const tagChar = String.fromCodePoint(0xe0020);
    const bom = String.fromCodePoint(0xfeff);
    const root = await fixture({
      "AGENTS.md": `safe line\npoison${bidi}line\n`,
      "skills/demo/SKILL.md": `line1\n${zwsp}hidden${tagChar}\n`,
      "midbom.md": `hello${bom}world\n`
    });

    try {
      const { failures } = await checkNoHiddenControlChars(root);
      assert.equal(failures.length, 4);
      assert.match(failures.join("\n"), /AGENTS\.md:2:7 contains hidden Unicode control character U\+202E/);
      assert.match(failures.join("\n"), /SKILL\.md:2:1 contains hidden Unicode control character U\+200B/);
      assert.match(failures.join("\n"), /SKILL\.md:2:8 contains hidden Unicode control character U\+E0020/);
      assert.match(failures.join("\n"), /midbom\.md:1:6 contains hidden Unicode control character U\+FEFF/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("check-invariants: config JSON and workflow security", () => {
  it("validates JSON config syntax", async () => {
    const root = await fixture({ "configs/good.json": '{"ok":true}\n' });
    try { assert.deepEqual((await checkConfigJson(root)).failures, []); }
    finally { await rm(root, { recursive: true, force: true }); }
  });

  it("fails malformed JSON configs", async () => {
    const root = await fixture({ "configs/bad.json": '{"ok":}\n' });
    try {
      const { failures } = await checkConfigJson(root);
      assert.equal(failures.length, 1);
      assert.match(failures[0], /configs\/bad\.json is not valid JSON/);
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it("accepts an explicit permission block and non-interpolated script", async () => {
    const root = await fixture({ ".github/workflows/ci.yml": "permissions:\n  contents: read\njobs:\n  test:\n    steps:\n      - run: npm test\n" });
    try { assert.deepEqual((await checkWorkflowSecurity(root)).failures, []); }
    finally { await rm(root, { recursive: true, force: true }); }
  });

  it("fails missing permissions and direct event interpolation in run scripts", async () => {
    const root = await fixture({
      ".github/workflows/unsafe.yml": "jobs:\n  test:\n    steps:\n      - run: |\n          echo \"${{ github.event.pull_request.title }}\"\n"
    });
    try {
      const { failures } = await checkWorkflowSecurity(root);
      assert.equal(failures.length, 2);
      assert.match(failures.join("\n"), /no explicit permissions/);
      assert.match(failures.join("\n"), /untrusted GitHub event data/);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});

describe("project doctor", () => {
  it("reports safe project setup and does not create files", async () => {
    const root = await fixture({
      "AGENTS.md": "# Instructions\n",
      ".codex/config.toml": 'sandbox_mode = "workspace-write"\napproval_policy = "on-request"\n',
      ".agents/skills/demo/SKILL.md": "---\nname: demo\ndescription: A demo skill.\n---\n"
    });
    try {
      const findings = await inspectProject(root);
      assert.ok(findings.length === 3);
      assert.ok(findings.every((item) => item.status === "pass"));
      assert.equal(printDoctorReport(findings, { log() {} }), 0);
      assert.deepEqual(await readdir(root), [".agents", ".codex", "AGENTS.md"]);
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it("flags dangerous config and malformed skill frontmatter", async () => {
    const root = await fixture({
      ".codex/config.toml": 'sandbox_mode = "danger-full-access"\napproval_policy = "never"\n',
      ".agents/skills/demo/SKILL.md": "---\nname: wrong\n---\n"
    });
    try {
      const findings = await inspectProject(root);
      assert.ok(findings.some((item) => item.label === ".codex/config.toml" && item.status === "fail"));
      assert.ok(findings.some((item) => item.label.endsWith("SKILL.md") && item.status === "fail"));
      assert.equal(printDoctorReport(findings, { log() {} }), 1);
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it("does not follow a skills directory symlink", async () => {
    const root = await fixture({ "outside/demo/SKILL.md": "---\nname: demo\ndescription: outside\n---\n" });
    try {
      await mkdir(join(root, ".agents"), { recursive: true });
      await symlink(join(root, "outside"), join(root, ".agents/skills"));
      const findings = await inspectProject(root);
      assert.ok(findings.some((item) => item.label === ".agents/skills" && item.status === "fail"));
      assert.equal(findings.some((item) => item.label.includes("outside")), false);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
