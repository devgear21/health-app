# The repo pins LF line endings

Status: ready-for-agent
Category: enhancement
Severity: low
Source: retro of the live-standings session, 2026-11-25

## Report

The checkout has `core.autocrlf=true`, the files use LF, and there is no `.gitattributes`. Almost every git command prints "LF will be replaced by CRLF the next time Git touches it", once per changed file; one `git diff --stat` printed 25 of them. Scripted multi-line edits also failed silently when their line endings didn't match the file's.

## Agent Brief

**Category:** enhancement
**Summary:** A `.gitattributes` keeps text files LF in the working tree on every OS, and git stops warning.

**Desired behavior:**
- `.gitattributes` with `* text=auto eol=lf`, plus `binary` for images and other non-text files in the repo.
- One renormalisation commit (`git add --renormalize .`) containing only line-ending changes.

**Acceptance criteria:**
- [ ] `git status` and `git diff` print no CRLF warnings on Windows with `core.autocrlf=true`.
- [ ] The renormalisation commit changes line endings only (`git diff --ignore-all-space` against its parent is empty).
- [ ] Typecheck, lint and unit tests pass.

**Out of scope:**
- Reformatting code.
