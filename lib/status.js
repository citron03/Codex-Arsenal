import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { readPackagedSourceFile } from "./installer.js";
import { assertNoSymlinkPath, pathExists, resolveContainedPath } from "./safe-paths.js";

function diffLines(installed, packaged, destination) {
  const before = installed.split(/\r?\n/);
  const after = packaged.split(/\r?\n/);
  if (before.at(-1) === "") before.pop();
  if (after.at(-1) === "") after.pop();
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) suffix += 1;

  const removed = before.slice(prefix, before.length - suffix);
  const added = after.slice(prefix, after.length - suffix);
  return [
    `--- installed/${destination}`,
    `+++ packaged/${destination}`,
    `@@ lines ${prefix + 1}-${Math.max(before.length - suffix, prefix + 1)} @@`,
    ...removed.map((line) => `-${line}`),
    ...added.map((line) => `+${line}`)
  ].join("\n");
}

export async function inspectInstalledItems(items, targetDir, options = {}) {
  const root = path.resolve(targetDir);
  const readSource = options.readSourceFile ?? readPackagedSourceFile;
  const results = [];

  for (const item of items) {
    for (const file of item.files) {
      try {
        const destination = resolveContainedPath(root, file.dest);
        await assertNoSymlinkPath(root, destination);
        if (!(await pathExists(destination))) {
          results.push({ item: item.id, path: file.dest, status: "missing" });
          continue;
        }
        const info = await lstat(destination);
        if (!info.isFile()) throw new Error("destination is not a regular file");
        const installed = await readFile(destination, "utf8");
        const packaged = await readSource(file.src);
        results.push({
          item: item.id,
          path: file.dest,
          status: installed === packaged ? "up-to-date" : "modified",
          ...(installed === packaged || !options.diff ? {} : { diff: diffLines(installed, packaged, file.dest) })
        });
      } catch (error) {
        results.push({ item: item.id, path: file.dest, status: "unsafe", error: error.message });
      }
    }
  }

  return results;
}

export function printStatusReport(results, output = console) {
  output.log("codex-arsenal status (read-only)\n");
  for (const result of results) {
    output.log(`  ${result.status.padEnd(10)} ${result.path}${result.error ? ` (${result.error})` : ""}`);
    if (result.diff) output.log(result.diff);
  }
  const counts = new Map();
  for (const result of results) counts.set(result.status, (counts.get(result.status) ?? 0) + 1);
  output.log(`\n${["up-to-date", "modified", "missing", "unsafe"].filter((status) => counts.has(status)).map((status) => `${counts.get(status)} ${status}`).join(", ") || "No manifest files selected"}.`);
  return results.some((result) => result.status === "unsafe") ? 1 : 0;
}
