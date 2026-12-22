# Inspect Installed Files

`codex-arsenal status` compares a target project's files listed in the package
manifest with the corresponding packaged source files. It is useful before
deciding whether to reinstall with `--force`.

```bash
npx codex-arsenal status
npx codex-arsenal status agents-md skill-security-review --diff
npx codex-arsenal status --dir ./path/to/project
```

The command reports each destination as:

- `up-to-date`: the installed UTF-8 content exactly matches the packaged file.
- `modified`: the destination exists but differs from the packaged file.
- `missing`: the destination does not exist.
- `unsafe`: the destination escapes the target, traverses a symbolic link, is
  not a regular file, or could not be inspected.

`--diff` prints the differing line blocks for modified files. The comparison is
read-only; it creates no directories, downloads no source files, and never
changes target content. Unknown item IDs fail rather than being ignored. Use
`--force` with `get` only after reviewing what local changes would be replaced.
