import { execFile } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import { installItems, runInit } from "../lib/installer.js";
import { MANIFEST } from "../lib/manifest.js";
import { inspectInstalledItems } from "../lib/status.js";

const execFileAsync = promisify(execFile);

describe("installer", () => {
  it("copies selected manifest files into the target directory", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-"));
    const item = MANIFEST.find((entry) => entry.id === "agents-md");

    try {
      const result = await installItems([item], targetDir);
      const copied = await readFile(join(targetDir, "AGENTS.md"), "utf8");

      assert.equal(result.installed, 1);
      assert.equal(result.failed, 0);
      assert.deepEqual(result.successes, ["AGENTS.md"]);
      assert.match(copied, /Behavioral guidelines/);
    } finally {
      await rm(targetDir, { recursive: true, force: true });
    }
  });

  it("does not log an install message for failed files", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-"));
    const originalLog = console.log;
    const messages = [];

    console.log = (message = "") => {
      messages.push(String(message));
    };

    try {
      const result = await runInit({
        preSelected: [
          {
            id: "broken-item",
            files: [{ src: "missing.txt", dest: "missing.txt" }]
          }
        ],
        skipPrompt: true,
        dir: targetDir,
        readSourceFile: async () => {
          throw new Error("boom");
        }
      });

      assert.equal(result.installed, 0);
      assert.equal(result.failed, 1);
      assert.deepEqual(result.successes, []);
      assert.doesNotMatch(messages.join("\n"), /installed missing\.txt/);
      assert.match(messages.join("\n"), /failed missing\.txt \(boom\)/);
    } finally {
      console.log = originalLog;
      await rm(targetDir, { recursive: true, force: true });
    }
  });

  it("skips existing files by default instead of overwriting user content", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-"));
    const item = MANIFEST.find((entry) => entry.id === "agents-md");

    try {
      await writeFile(join(targetDir, "AGENTS.md"), "user content", "utf8");

      const result = await installItems([item], targetDir);
      const copied = await readFile(join(targetDir, "AGENTS.md"), "utf8");

      assert.equal(result.installed, 0);
      assert.equal(result.failed, 0);
      assert.deepEqual(result.successes, []);
      assert.deepEqual(result.skipped, ["AGENTS.md"]);
      assert.equal(copied, "user content");
    } finally {
      await rm(targetDir, { recursive: true, force: true });
    }
  });

  it("overwrites existing files only when force is enabled", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-"));
    const item = MANIFEST.find((entry) => entry.id === "agents-md");

    try {
      await writeFile(join(targetDir, "AGENTS.md"), "user content", "utf8");

      const result = await installItems([item], targetDir, { force: true });
      const copied = await readFile(join(targetDir, "AGENTS.md"), "utf8");

      assert.equal(result.installed, 1);
      assert.equal(result.failed, 0);
      assert.deepEqual(result.skipped, []);
      assert.match(copied, /Behavioral guidelines/);
    } finally {
      await rm(targetDir, { recursive: true, force: true });
    }
  });

  it("reads packaged source files instead of target files when forcing from a target cwd", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-"));
    const originalCwd = process.cwd();
    const item = MANIFEST.find((entry) => entry.id === "agents-md");

    try {
      await writeFile(join(targetDir, "AGENTS.md"), "user content", "utf8");
      process.chdir(targetDir);

      const result = await installItems([item], targetDir, { force: true });
      const copied = await readFile(join(targetDir, "AGENTS.md"), "utf8");

      assert.equal(result.installed, 1);
      assert.match(copied, /Behavioral guidelines/);
    } finally {
      process.chdir(originalCwd);
      await rm(targetDir, { recursive: true, force: true });
    }
  });

  it("refuses to overwrite through a symbolic link, even with --force", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "codex-arsenal-symlink-"));
    const targetDir = join(rootDir, "target");
    const outsideFile = join(rootDir, "outside.txt");
    const item = MANIFEST.find((entry) => entry.id === "agents-md");

    try {
      await mkdir(targetDir, { recursive: true });
      await writeFile(outsideFile, "original", "utf8");
      await symlink(outsideFile, join(targetDir, "AGENTS.md"));

      const result = await installItems([item], targetDir, { force: true });

      assert.equal(result.installed, 0);
      assert.equal(result.failed, 1);
      assert.match(result.failures[0].error, /symbolic link/);
      assert.equal(await readFile(outsideFile, "utf8"), "original");
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  it("refuses to write through a symbolic-link parent directory", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "codex-arsenal-parent-link-"));
    const targetDir = join(rootDir, "target");
    const outsideDir = join(rootDir, "outside");
    try {
      await mkdir(targetDir);
      await mkdir(outsideDir);
      await symlink(outsideDir, join(targetDir, "linked"));
      const result = await installItems(
        [{ id: "link-parent", files: [{ src: "source.txt", dest: "linked/escape.txt" }] }],
        targetDir,
        { readSourceFile: async () => "blocked" }
      );
      assert.equal(result.failed, 1);
      assert.match(result.failures[0].error, /symbolic link/);
      await assert.rejects(readFile(join(outsideDir, "escape.txt")), { code: "ENOENT" });
    } finally { await rm(rootDir, { recursive: true, force: true }); }
  });

  it("rejects manifest destinations outside the target directory", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "codex-arsenal-boundary-"));
    const targetDir = join(rootDir, "target");
    const outsideFile = join(rootDir, "escape.txt");

    try {
      const result = await installItems(
        [{ id: "unsafe-item", files: [{ src: "source.txt", dest: "../escape.txt" }] }],
        targetDir,
        { readSourceFile: async () => "unsafe content" }
      );

      assert.equal(result.installed, 0);
      assert.equal(result.failed, 1);
      assert.match(result.failures[0].error, /escapes target directory/);
      await assert.rejects(readFile(outsideFile, "utf8"), { code: "ENOENT" });
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  it("dry-run leaves an absent target tree uncreated and does not read source files", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "codex-arsenal-dryrun-absent-"));
    const targetDir = join(rootDir, "not-created-yet");
    const item = MANIFEST.find((entry) => entry.id === "option-plan-counterargument");
    let sourceReads = 0;

    try {
      const result = await installItems([item], targetDir, {
        dryRun: true,
        readSourceFile: async () => {
          sourceReads += 1;
          return "should not be read";
        }
      });

      assert.equal(result.dryRun, true);
      assert.equal(result.installed, 0);
      assert.equal(result.failed, 0);
      assert.equal(sourceReads, 0);
      assert.deepEqual(result.plan, [
        {
          item: "option-plan-counterargument",
          src: "skills/plan-counterargument/SKILL.md",
          dest: ".agents/skills/plan-counterargument/SKILL.md",
          action: "install"
        }
      ]);
      await assert.rejects(access(targetDir), { code: "ENOENT" });
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  it("dry-run reports existing conflicts and --force overwrites without modifying files", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-dryrun-existing-"));
    const item = MANIFEST.find((entry) => entry.id === "agents-md");

    try {
      await writeFile(join(targetDir, "AGENTS.md"), "local edits", "utf8");

      const skipPreview = await installItems([item], targetDir, { dryRun: true });
      assert.equal(skipPreview.installed, 0);
      assert.deepEqual(skipPreview.plan[0].action, "skip");
      assert.equal(await readFile(join(targetDir, "AGENTS.md"), "utf8"), "local edits");

      const overwritePreview = await installItems([item], targetDir, { dryRun: true, force: true });
      assert.equal(overwritePreview.installed, 0);
      assert.deepEqual(overwritePreview.plan[0].action, "overwrite");
      assert.equal(await readFile(join(targetDir, "AGENTS.md"), "utf8"), "local edits");
    } finally {
      await rm(targetDir, { recursive: true, force: true });
    }
  });

  it("dry-run rejects unsafe destinations and symlink overwrites", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "codex-arsenal-dryrun-unsafe-"));
    const targetDir = join(rootDir, "target");
    const outsideFile = join(rootDir, "outside.txt");

    try {
      await mkdir(targetDir, { recursive: true });
      await writeFile(outsideFile, "keep", "utf8");
      await symlink(outsideFile, join(targetDir, "AGENTS.md"));

      const escapeResult = await installItems(
        [{ id: "unsafe", files: [{ src: "a.txt", dest: "../outside.txt" }] }],
        targetDir,
        { dryRun: true }
      );
      assert.equal(escapeResult.failed, 1);
      assert.match(escapeResult.failures[0].error, /escapes target directory/);

      const symlinkResult = await installItems(
        [MANIFEST.find((entry) => entry.id === "agents-md")],
        targetDir,
        { dryRun: true, force: true }
      );
      assert.equal(symlinkResult.failed, 1);
      assert.match(symlinkResult.failures[0].error, /Refusing to write through a symbolic link/);
      assert.equal(await readFile(outsideFile, "utf8"), "keep");
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  it("runInit dry-run prints planned actions and marks preview as path/conflict only", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-runinit-dryrun-"));
    const originalLog = console.log;
    const messages = [];

    console.log = (message = "") => {
      messages.push(String(message));
    };

    try {
      await writeFile(join(targetDir, "AGENTS.md"), "existing", "utf8");
      const items = [
        MANIFEST.find((entry) => entry.id === "agents-md"),
        MANIFEST.find((entry) => entry.id === "config-codex")
      ];

      await runInit({ preSelected: items, skipPrompt: true, dir: targetDir, dryRun: true });
      const skipOut = messages.join("\n");
      assert.match(skipOut, /not a content diff/);
      assert.match(skipOut, /would skip AGENTS\.md \(already exists\)/);
      assert.match(skipOut, /would install \.codex\/config\.toml/);

      messages.length = 0;
      await runInit({ preSelected: items, skipPrompt: true, dir: targetDir, dryRun: true, force: true });
      const forceOut = messages.join("\n");
      assert.match(forceOut, /would overwrite AGENTS\.md \(--force\)/);
      assert.match(forceOut, /would install \.codex\/config\.toml/);
      assert.equal(await readFile(join(targetDir, "AGENTS.md"), "utf8"), "existing");
      await assert.rejects(access(join(targetDir, ".codex")), { code: "ENOENT" });
    } finally {
      console.log = originalLog;
      await rm(targetDir, { recursive: true, force: true });
    }
  });

  it("CLI supports get --dry-run, init --yes --dry-run, and rejects invalid ids or interactive dry-run", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "codex-arsenal-cli-dryrun-"));
    const targetDir = join(rootDir, "project");
    const cliPath = new URL("../bin/cli.js", import.meta.url).pathname;

    try {
      const { stdout: initOut } = await execFileAsync(process.execPath, [
        cliPath,
        "init",
        "--yes",
        "--dry-run",
        "--dir",
        targetDir
      ]);
      assert.match(initOut, /would install AGENTS\.md/);
      await assert.rejects(access(targetDir), { code: "ENOENT" });

      const { stdout: getOut } = await execFileAsync(process.execPath, [
        cliPath,
        "get",
        "config-codex",
        "--dry-run",
        "--dir",
        targetDir
      ]);
      assert.match(getOut, /would install \.codex\/config\.toml/);
      await assert.rejects(access(targetDir), { code: "ENOENT" });

      await assert.rejects(
        execFileAsync(process.execPath, [cliPath, "get", "nonexistent-id", "--dry-run", "--dir", targetDir]),
        (error) => error.code === 1 && /Unknown item: nonexistent-id/.test(error.stderr)
      );

      await assert.rejects(
        execFileAsync(process.execPath, [cliPath, "init", "--dry-run", "--dir", targetDir]),
        (error) => error.code === 1 && /init --dry-run requires --yes/.test(error.stderr)
      );
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });
});

describe("installed file status", () => {
  const item = MANIFEST.find((entry) => entry.id === "agents-md");
  const packaged = "line one\nline two\nline three\n";
  const source = async () => packaged;

  it("reports missing, up-to-date, and modified destinations", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-status-"));
    try {
      await writeFile(join(targetDir, "AGENTS.md"), packaged, "utf8");
      const exact = await inspectInstalledItems([item], targetDir, { readSourceFile: source });
      assert.equal(exact[0].status, "up-to-date");
      await writeFile(join(targetDir, "AGENTS.md"), "line one\nlocal line\nline three\n", "utf8");
      const changed = await inspectInstalledItems([item], targetDir, { diff: true, readSourceFile: source });
      assert.equal(changed[0].status, "modified");
      assert.match(changed[0].diff, /-local line\n\+line two/);
      await rm(join(targetDir, "AGENTS.md"));
      const missing = await inspectInstalledItems([item], targetDir, { readSourceFile: source });
      assert.equal(missing[0].status, "missing");
      assert.deepEqual(await readdir(targetDir), []);
    } finally { await rm(targetDir, { recursive: true, force: true }); }
  });

  it("marks escaped destinations and symlink parents unsafe", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "codex-arsenal-status-path-"));
    const targetDir = join(rootDir, "target");
    const outsideDir = join(rootDir, "outside");
    try {
      await mkdir(targetDir);
      await mkdir(outsideDir);
      await writeFile(join(outsideDir, "secret.txt"), "private", "utf8");
      await symlink(outsideDir, join(targetDir, "linked"));
      const items = [
        { id: "escape", files: [{ src: "x", dest: "../outside/secret.txt" }] },
        { id: "symlink", files: [{ src: "x", dest: "linked/secret.txt" }] }
      ];
      const results = await inspectInstalledItems(items, targetDir, { readSourceFile: source });
      assert.deepEqual(results.map((result) => result.status), ["unsafe", "unsafe"]);
      assert.equal(await readFile(join(outsideDir, "secret.txt"), "utf8"), "private");
    } finally { await rm(rootDir, { recursive: true, force: true }); }
  });

  it("CLI supports status diffs and rejects invalid item IDs", async () => {
    const targetDir = await mkdtemp(join(tmpdir(), "codex-arsenal-status-cli-"));
    const cliPath = new URL("../bin/cli.js", import.meta.url).pathname;
    try {
      const { stdout } = await execFileAsync(process.execPath, [cliPath, "status", "agents-md", "--diff", "--dir", targetDir]);
      assert.match(stdout, /missing\s+AGENTS\.md/);
      await assert.rejects(
        execFileAsync(process.execPath, [cliPath, "status", "not-a-real-item", "--dir", targetDir]),
        (error) => error.code === 1 && /Unknown item: not-a-real-item/.test(error.stderr)
      );
    } finally { await rm(targetDir, { recursive: true, force: true }); }
  });
});
