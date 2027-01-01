import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE_URL, MANIFEST } from "./manifest.js";
import { fetchFile } from "./fetcher.js";
import { assertNoSymlinkPath, assertNotSymlink, pathExists, resolveContainedPath } from "./safe-paths.js";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function readPackagedSourceFile(src) {
  return readFile(path.join(PACKAGE_ROOT, src), "utf8");
}

export async function readSourceFile(src) {
  try {
    return await readFile(path.join(PACKAGE_ROOT, src), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
    return fetchFile(`${BASE_URL}/${src}`);
  }
}

export async function installItems(items, targetDir, opts = {}) {
  const resolvedTarget = path.resolve(targetDir);
  let installed = 0;
  let failed = 0;
  const successes = [];
  const skipped = [];
  const failures = [];
  const plan = [];
  const plannedWrites = new Set();
  const readSource = opts.readSourceFile || readSourceFile;
  const force = !!opts.force;
  const dryRun = !!opts.dryRun;

  for (const item of items) {
    for (const file of item.files) {
      try {
        const destination = resolveContainedPath(resolvedTarget, file.dest);
        const exists = (await pathExists(destination)) || plannedWrites.has(destination);

        if (dryRun) {
          if (exists && !force) {
            skipped.push(file.dest);
            plan.push({ item: item.id, src: file.src, dest: file.dest, action: "skip" });
            continue;
          }
          if (exists && force) {
            await assertNotSymlink(destination);
            plannedWrites.add(destination);
            plan.push({ item: item.id, src: file.src, dest: file.dest, action: "overwrite" });
            continue;
          }
          plannedWrites.add(destination);
          plan.push({ item: item.id, src: file.src, dest: file.dest, action: "install" });
          continue;
        }

        if (!force && exists) {
          skipped.push(file.dest);
          plan.push({ item: item.id, src: file.src, dest: file.dest, action: "skip" });
          continue;
        }

        const content = await readSource(file.src);
        await assertNoSymlinkPath(resolvedTarget, destination);
        await assertNotSymlink(destination);
        await mkdir(path.dirname(destination), { recursive: true });
        await assertNoSymlinkPath(resolvedTarget, destination);
        await writeFile(destination, content, "utf8");
        installed += 1;
        successes.push(file.dest);
        plan.push({
          item: item.id,
          src: file.src,
          dest: file.dest,
          action: exists ? "overwrite" : "install"
        });
      } catch (error) {
        failed += 1;
        failures.push({ item: item.id, file: file.src, dest: file.dest, error: error.message });
      }
    }
  }

  return { dryRun, installed, failed, successes, skipped, failures, plan, targetDir: resolvedTarget };
}

function defaultItems() {
  return MANIFEST.filter((item) => item.default);
}

async function askForItems(preSelected = defaultItems()) {
  const rl = createInterface({ input, output });
  try {
    console.log("\nInstallable Codex-Arsenal items:\n");
    MANIFEST.forEach((item, index) => {
      const checked = preSelected.some((selected) => selected.id === item.id) ? "*" : " ";
      console.log(`${String(index + 1).padStart(2, " ")}. [${checked}] ${item.id} - ${item.description}`);
    });
    const answer = await rl.question("\nChoose item numbers separated by commas, or press Enter for defaults: ");
    if (!answer.trim()) {
      return preSelected;
    }

    const selectedIndexes = answer
      .split(",")
      .map((part) => Number(part.trim()) - 1)
      .filter((index) => Number.isInteger(index) && MANIFEST[index]);

    return selectedIndexes.map((index) => MANIFEST[index]);
  } finally {
    rl.close();
  }
}

export async function runInit(opts = {}) {
  const dryRun = !!opts.dryRun;
  if (dryRun && !opts.skipPrompt && !opts.yes) {
    throw new Error("--dry-run requires non-interactive mode (--yes or get)");
  }

  const selected = opts.skipPrompt || opts.yes
    ? opts.preSelected || defaultItems()
    : await askForItems(opts.preSelected || defaultItems());

  if (!selected.length) {
    console.log("No items selected.");
    return {
      dryRun,
      installed: 0,
      failed: 0,
      successes: [],
      skipped: [],
      failures: [],
      plan: [],
      targetDir: path.resolve(opts.dir || ".")
    };
  }

  const result = await installItems(selected, opts.dir || process.cwd(), {
    readSourceFile: opts.readSourceFile,
    force: opts.force,
    dryRun
  });

  if (dryRun) {
    console.log(`Dry run for ${result.targetDir} (path and conflict preview only; not a content diff):`);
    for (const entry of result.plan) {
      if (entry.action === "install") {
        console.log(`would install ${entry.dest}`);
      } else if (entry.action === "skip") {
        console.log(`would skip ${entry.dest} (already exists)`);
      } else if (entry.action === "overwrite") {
        console.log(`would overwrite ${entry.dest} (--force)`);
      }
    }
    for (const failure of result.failures) {
      console.log(`failed ${failure.dest} (${failure.error})`);
    }
    const installCount = result.plan.filter((entry) => entry.action === "install").length;
    const skipCount = result.plan.filter((entry) => entry.action === "skip").length;
    const overwriteCount = result.plan.filter((entry) => entry.action === "overwrite").length;
    console.log(
      `\nDry run complete (no files written): ${installCount} would install` +
        `${skipCount ? `, ${skipCount} would skip` : ""}` +
        `${overwriteCount ? `, ${overwriteCount} would overwrite` : ""}` +
        `${result.failed ? `, ${result.failed} failed` : ""}.`
    );
    return result;
  }

  for (const file of result.successes) {
    console.log(`installed ${file}`);
  }
  for (const file of result.skipped) {
    console.log(`skipped ${file} (already exists; use --force to overwrite)`);
  }
  for (const failure of result.failures) {
    console.log(`failed ${failure.dest} (${failure.error})`);
  }
  console.log(
    `\nDone: ${result.installed} installed${result.skipped.length ? `, ${result.skipped.length} skipped` : ""}${result.failed ? `, ${result.failed} failed` : ""}.`
  );
  return result;
}
