import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BASE_URL, MANIFEST, REPO, findManifestItems } from "../lib/manifest.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("manifest", () => {
  it("uses the real GitHub repository for published package fetches", () => {
    assert.equal(REPO, "citron03/Codex-Arsenal");
    assert.equal(BASE_URL, "https://raw.githubusercontent.com/citron03/Codex-Arsenal/main");
  });

  it("provides the top-level repository sections promised by the README", async () => {
    for (const directory of [
      "plugins",
      "skills",
      "prompts",
      "workflows",
      "configs",
      "references",
      "examples"
    ]) {
      await access(path.join(REPO_ROOT, directory));
    }
  });

  it("contains the README categories with installable items", () => {
    const categories = new Set(MANIFEST.map((item) => item.category));

    assert.deepEqual([...categories].sort(), [
      "Add-ons",
      "Behavior Guidelines",
      "Configs",
      "Plugins",
      "Prompts",
      "Skills",
      "Workflows"
    ]);
  });

  it("includes the session bootstrap and Obsidian bridge manifests", () => {
    const ids = new Set(MANIFEST.map((item) => item.id));

    assert.ok(ids.has("config-session-bootstrap"));
    assert.ok(ids.has("prompt-session-bootstrap"));
    assert.ok(ids.has("prompt-code-style"));
    assert.ok(ids.has("prompt-meaningful-work"));
    assert.ok(ids.has("skill-obsidian-session-loop"));
    assert.ok(ids.has("plugin-obsidian-codex-bridge"));
    assert.ok(ids.has("option-obsidian-session-loop"));
  });

  it("installs a current Codex TOML configuration rather than a JSON lookalike", async () => {
    const item = MANIFEST.find((entry) => entry.id === "config-codex");

    assert.deepEqual(item.files, [
      { src: "configs/codex/config.toml", dest: ".codex/config.toml" }
    ]);
    const config = await readFile(path.join(REPO_ROOT, "configs/codex/config.toml"), "utf8");
    assert.match(config, /^model = "gpt-6\.2-sol"$/m);
    assert.match(config, /^model_reasoning_effort = "medium"$/m);
    assert.match(config, /^approval_policy = "on-request"$/m);
    assert.match(config, /^sandbox_mode = "workspace-write"$/m);
  });

  it("keeps Obsidian writes disabled until a real vault is configured", async () => {
    const config = JSON.parse(await readFile(path.join(REPO_ROOT, "configs/codex/session-config.json"), "utf8"));

    assert.equal(config.obsidian.enabled, false);
    assert.ok(config.obsidian.vaultPath);
  });

  it("offers optional planning counterargument and token-efficient execution skills", () => {
    const ids = new Set(MANIFEST.map((item) => item.id));

    assert.ok(ids.has("option-plan-counterargument"));
    assert.ok(ids.has("option-token-efficient-execution"));
  });

  it("includes the Hermes Tweet operator skill manifest", async () => {
    const item = MANIFEST.find((entry) => entry.id === "skill-hermes-tweet");

    assert.equal(item.category, "Skills");
    assert.equal(item.label, "hermes-tweet");
    assert.deepEqual(item.files, [
      { src: "skills/hermes-tweet/SKILL.md", dest: ".agents/skills/hermes-tweet/SKILL.md" }
    ]);
    await access(path.join(REPO_ROOT, "skills/hermes-tweet/SKILL.md"));
  });

  it("focuses installable behavior guidance on Codex", () => {
    const behaviorItems = MANIFEST.filter((item) => item.category === "Behavior Guidelines");

    assert.deepEqual(behaviorItems.map((item) => item.id), ["agents-md"]);
    assert.deepEqual(behaviorItems.flatMap((item) => item.files.map((file) => file.src)), ["AGENTS.md"]);
  });

  it("installs the guidance under the file name Codex loads automatically", () => {
    const item = MANIFEST.find((entry) => entry.id === "agents-md");

    assert.deepEqual(item.files, [{ src: "AGENTS.md", dest: "AGENTS.md" }]);
    assert.equal(item.default, true);
  });

  it("still resolves the previous codex-md id", () => {
    const [byAlias] = findManifestItems(["codex-md"]);
    const [byId] = findManifestItems(["agents-md"]);

    assert.equal(byAlias, byId);
  });

  it("rejects an id that is neither a known id nor an alias", () => {
    assert.throws(() => findManifestItems(["codex-md-typo"]), /Unknown item: codex-md-typo/);
  });

  it("includes the agent-change verification skill", async () => {
    const item = MANIFEST.find((entry) => entry.id === "skill-verifying-agent-changes");

    assert.equal(item.category, "Skills");
    assert.deepEqual(item.files, [
      {
        src: "skills/verifying-agent-changes/SKILL.md",
        dest: ".agents/skills/verifying-agent-changes/SKILL.md"
      }
    ]);
    await access(path.join(REPO_ROOT, "skills/verifying-agent-changes/SKILL.md"));
  });

  it("includes project verification, impact analysis, and decision trail skills", async () => {
    const expected = [
      ["skill-create-verification-skill", "create-verification-skill"],
      ["skill-change-impact-analysis", "change-impact-analysis"],
      ["skill-decision-trail", "decision-trail"]
    ];

    for (const [id, name] of expected) {
      const item = MANIFEST.find((entry) => entry.id === id);
      assert.equal(item.category, "Skills");
      assert.deepEqual(item.files, [
        { src: `skills/${name}/SKILL.md`, dest: `.agents/skills/${name}/SKILL.md` }
      ]);
      await access(path.join(REPO_ROOT, `skills/${name}/SKILL.md`));
    }
  });

  it("installs the anti-AI-slop skill and its research guide", () => {
    const item = MANIFEST.find((entry) => entry.id === "skill-anti-ai-slop");

    assert.equal(item.category, "Skills");
    assert.deepEqual(item.files, [
      { src: "skills/anti-ai-slop/SKILL.md", dest: ".agents/skills/anti-ai-slop/SKILL.md" },
      {
        src: "skills/anti-ai-slop/references/quality-signals.md",
        dest: ".agents/skills/anti-ai-slop/references/quality-signals.md"
      }
    ]);
  });

  it("installs the skill orchestrator into Codex's skill directory", () => {
    const item = MANIFEST.find((entry) => entry.id === "skill-orchestrator");

    assert.equal(item.category, "Skills");
    assert.deepEqual(item.files, [
      { src: "skills/skill-orchestrator/SKILL.md", dest: ".agents/skills/skill-orchestrator/SKILL.md" }
    ]);
  });

  it("installs the security review skill into Codex's skill directory", async () => {
    const item = MANIFEST.find((entry) => entry.id === "skill-security-review");

    assert.equal(item.category, "Skills");
    assert.deepEqual(item.files, [
      { src: "skills/security-review/SKILL.md", dest: ".agents/skills/security-review/SKILL.md" }
    ]);
    await access(path.join(REPO_ROOT, "skills/security-review/SKILL.md"));
  });

  // Codex scans `.agents/skills` and never a plain `skills/` directory, so a
  // skill installed anywhere else is inert however well formed it is. The
  // repository keeps its readable `skills/` layout as the source.
  it("installs every skill where Codex discovers it", () => {
    const skillFiles = MANIFEST.flatMap((item) => item.files).filter((file) => file.dest.endsWith("SKILL.md"));

    assert.ok(skillFiles.length >= 8, "expected the manifest to install skills");
    for (const file of skillFiles) {
      assert.match(file.dest, /^\.agents\/skills\/[a-z0-9-]+\/SKILL\.md$/, `${file.src} installs to ${file.dest}`);
      assert.match(file.src, /^skills\/[a-z0-9-]+\/SKILL\.md$/, `${file.src} is not in the repository layout`);
    }
  });

  it("points every file entry at an existing repository file", async () => {
    for (const item of MANIFEST) {
      assert.ok(item.id, "item id is required");
      assert.ok(item.label, `${item.id} label is required`);
      assert.ok(item.description, `${item.id} description is required`);
      assert.ok(item.files.length > 0, `${item.id} must install at least one file`);

      for (const file of item.files) {
        await access(path.join(REPO_ROOT, file.src));
      }
    }
  });
});
