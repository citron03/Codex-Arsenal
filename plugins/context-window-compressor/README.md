# context-window-compressor

Plugin sketch for compressing long coding-session context into a compact handoff.

**Status: sketch only.** The repository ships `decision-trail` for durable
decisions and task handoffs, but does not currently ship a context compressor.

## Goal

Preserve decisions, open questions, changed files, commands run, and verification status while removing repetitive exploration details.

## Graduation or Retirement

Graduate this sketch only when repeated handoff work demonstrates a concrete
gap that `decision-trail` does not cover, a measurable fidelity test can show
that the summary preserves decisions, open questions, changed files, commands,
and verification without inventing facts, and the package meets the current
Codex plugin format with an end-to-end test. Retire the sketch if that evidence
does not emerge or if the existing skill covers the need; do not maintain a
placeholder indefinitely.
