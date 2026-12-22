import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const HIDDEN_CODEPOINTS = new Set([0x061c, 0x200e, 0x200f, 0x2060, 0xfeff]);

function hasHiddenControl(contents) {
  for (const character of contents) {
    const codepoint = character.codePointAt(0);
    if (
      HIDDEN_CODEPOINTS.has(codepoint) ||
      (codepoint >= 0x200b && codepoint <= 0x200d) ||
      (codepoint >= 0x202a && codepoint <= 0x202e) ||
      (codepoint >= 0x2066 && codepoint <= 0x2069) ||
      (codepoint >= 0xe0000 && codepoint <= 0xe007f)
    ) return true;
  }
  return false;
}

async function hasSymlinkAncestor(root, target) {
  const relative = path.relative(root, target);
  let current = root;
  for (const part of relative.split(path.sep).slice(0, -1)) {
    current = path.join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink()) return true;
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  }
  return false;
}

async function readRegularFile(root, file) {
  try {
    if (await hasSymlinkAncestor(root, file)) return { error: "parent path contains a symbolic link" };
    const info = await lstat(file);
    if (!info.isFile()) return { error: "not a regular file" };
    return { contents: await readFile(file, "utf8") };
  } catch (error) {
    if (error.code === "ENOENT") return { missing: true };
    return { error: error.message };
  }
}

function finding(label, status, detail) {
  return { label, status, detail };
}

export async function inspectProject(root) {
  const findings = [];
  const agents = await readRegularFile(root, path.join(root, "AGENTS.md"));
  findings.push(
    agents.contents !== undefined
      ? finding("AGENTS.md", hasHiddenControl(agents.contents) ? "fail" : "pass", hasHiddenControl(agents.contents) ? "hidden Unicode control character found" : "present; no hidden Unicode controls found")
      : finding("AGENTS.md", agents.error ? "fail" : "warn", agents.error ?? "not found")
  );

  const configPath = path.join(root, ".codex", "config.toml");
  const config = await readRegularFile(root, configPath);
  if (config.contents === undefined) {
    findings.push(finding(".codex/config.toml", config.error ? "fail" : "warn", config.error ?? "not found"));
  } else if (hasHiddenControl(config.contents)) {
    findings.push(finding(".codex/config.toml", "fail", "hidden Unicode control character found"));
  } else {
    const sandbox = config.contents.match(/^\s*sandbox_mode\s*=\s*["']([^"']+)["']/m)?.[1];
    const approval = config.contents.match(/^\s*approval_policy\s*=\s*["']([^"']+)["']/m)?.[1];
    const unsafe = sandbox === "danger-full-access" || approval === "never";
    const safe = sandbox === "workspace-write" && approval === "on-request";
    findings.push(finding(".codex/config.toml", unsafe ? "fail" : safe ? "pass" : "warn", `sandbox_mode=${sandbox ?? "unset"}; approval_policy=${approval ?? "unset"}`));
  }

  const skillsDir = path.join(root, ".agents", "skills");
  try {
    if (await hasSymlinkAncestor(root, path.join(skillsDir, "placeholder"))) {
      findings.push(finding(".agents/skills", "fail", "parent path contains a symbolic link"));
      return findings;
    }
    if ((await lstat(skillsDir)).isSymbolicLink()) {
      findings.push(finding(".agents/skills", "fail", "directory is a symbolic link"));
      return findings;
    }
    const entries = await readdir(skillsDir, { withFileTypes: true });
    const skillDirs = entries.filter((entry) => entry.isDirectory());
    for (const entry of entries.filter((item) => item.isSymbolicLink())) {
      findings.push(finding(path.join(".agents", "skills", entry.name), "fail", "symbolic links are not inspected"));
    }
    if (!skillDirs.length) findings.push(finding(".agents/skills", "warn", "no skill directories found"));
    for (const entry of skillDirs) {
      const relative = path.join(".agents", "skills", entry.name, "SKILL.md");
      const skill = await readRegularFile(root, path.join(root, relative));
      if (skill.contents === undefined) {
        findings.push(finding(relative, "fail", skill.error ?? "missing SKILL.md"));
        continue;
      }
      const frontmatter = skill.contents.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] ?? "";
      const name = frontmatter.match(/^name:\s*(.*?)\s*$/m)?.[1];
      const description = frontmatter.match(/^description:\s*(.*?)\s*$/m)?.[1];
      const valid =
        name === entry.name &&
        name.length <= 64 &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) &&
        Boolean(description) &&
        description.length <= 1024;
      const status = hasHiddenControl(skill.contents) || !valid ? "fail" : "pass";
      const detail = hasHiddenControl(skill.contents)
        ? "hidden Unicode control character found"
        : valid ? "frontmatter name and description valid" : "invalid or missing name/description frontmatter";
      findings.push(finding(relative, status, detail));
    }
  } catch (error) {
    findings.push(finding(".agents/skills", "warn", error.code === "ENOENT" ? "not found" : error.message));
  }

  return findings;
}

export function printDoctorReport(findings, output = console) {
  output.log("codex-arsenal doctor (read-only)\n");
  for (const item of findings) output.log(`  ${item.status.toUpperCase().padEnd(4)} ${item.label}: ${item.detail}`);
  const failed = findings.some((item) => item.status === "fail");
  output.log(failed ? "\nUnsafe or invalid project configuration found." : "\nNo unsafe configuration detected in inspected files.");
  return failed ? 1 : 0;
}
