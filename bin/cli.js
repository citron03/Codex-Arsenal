#!/usr/bin/env node
import path from "node:path";
import { ID_COLUMN_WIDTH, MANIFEST, findManifestItems } from "../lib/manifest.js";
import { runInit } from "../lib/installer.js";
import { readOption } from "../lib/cli-options.js";
import { inspectProject, printDoctorReport } from "../lib/doctor.js";
import { inspectInstalledItems, printStatusReport } from "../lib/status.js";

function printHelp() {
  console.log(`codex-arsenal

Usage:
  codex-arsenal init [--yes] [--force] [--dry-run] [--dir <path>]
  codex-arsenal list
  codex-arsenal get <id...> [--force] [--dry-run] [--dir <path>]
  codex-arsenal doctor [--dir <path>]
  codex-arsenal status [<id...>] [--diff] [--dir <path>]

By default, existing files are skipped. Use --force to overwrite them.
Use --dry-run with get or init --yes for a path and conflict preview without writing files.
doctor inspects project guidance and Codex settings without executing or modifying them.
status compares installed manifest files with packaged files without writing to the project.
`);
}

function nonOptionArgs(args) {
  const result = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--dir" || arg === "-d") {
      index += 1;
      continue;
    }
    if (arg === "--yes" || arg === "-y" || arg === "--force" || arg === "--dry-run") {
      continue;
    }
    result.push(arg);
  }
  return result;
}

function printList() {
  let currentCategory = "";
  for (const item of MANIFEST) {
    if (item.category !== currentCategory) {
      currentCategory = item.category;
      console.log(`\n${currentCategory}`);
    }
    console.log(`  ${item.id.padEnd(ID_COLUMN_WIDTH)} ${item.description}`);
  }
  console.log();
}

async function main(argv) {
  const [command = "init", ...args] = argv;
  const dir = readOption(args, "--dir", readOption(args, "-d", process.cwd()));
  const force = args.includes("--force");
  const dryRun = args.includes("--dry-run");

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  if (command === "list") {
    printList();
    return;
  }

  if (command === "doctor") {
    const findings = await inspectProject(path.resolve(dir));
    if (printDoctorReport(findings) !== 0) process.exitCode = 1;
    return;
  }

  if (command === "status") {
    const ids = args.filter((arg, index) => {
      if (arg === "--dir" || arg === "-d") return false;
      if (index > 0 && (args[index - 1] === "--dir" || args[index - 1] === "-d")) return false;
      return arg !== "--diff";
    });
    const items = ids.length ? findManifestItems(ids) : MANIFEST;
    const results = await inspectInstalledItems(items, dir, { diff: args.includes("--diff") });
    if (printStatusReport(results) !== 0) process.exitCode = 1;
    return;
  }

  if (command === "get") {
    const ids = nonOptionArgs(args);
    if (!ids.length) {
      throw new Error("get requires at least one item id");
    }
    const result = await runInit({
      preSelected: findManifestItems(ids),
      skipPrompt: true,
      dir,
      force,
      dryRun
    });
    if (result.failed > 0) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === "init") {
    const yes = args.includes("--yes") || args.includes("-y");
    if (dryRun && !yes) {
      throw new Error("init --dry-run requires --yes");
    }
    const result = await runInit({ yes, dir, force, dryRun });
    if (result.failed > 0) {
      process.exitCode = 1;
    }
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
