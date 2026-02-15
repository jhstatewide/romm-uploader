# Unix Output Implementation Plan for romm-uploader

## High‑Priority
- [x] Add `--verbose` / `-v` flag to toggle detailed plan output.
- [x] Move detailed plan and emojis to stderr when not verbose; default to concise progress line.
- [x] Implement proper exit codes (0 success, 1 generic failure, 2 usage error).

## Medium‑Priority
- [x] Add `--json` flag for machine‑readable JSON summary.
- [x] Implement TTY‑aware progress (no animations when not a TTY).
- [x] Add `--no-color` flag and respect `NO_COLOR`/`MYAPP_NO_COLOR` env vars.

## Low‑Priority
- [x] Ensure `--help` works in any position; concise help by default, full help with `-h`/`--help`.
- [x] Add `--version` flag that prints version and exits.
- [x] Refactor summary output to stable, parsable format.