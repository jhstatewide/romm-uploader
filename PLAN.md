# ROMM Uploader CLI - Implementation Plan

## 1) Goal
Build a Linux-first TypeScript CLI that:
- Accepts one or more ROM file paths as arguments.
- Computes checksums for each ROM.
- Queries ROMM to check whether each ROM already exists.
- Uploads only ROMs that are not already present.
- Produces clear terminal output and proper exit codes.

## 2) Scope and Constraints
- Platform: Linux.
- Language/runtime: TypeScript + Node.js.
- Interface: CLI only (no web UI).
- Inputs: individual files and optionally directories/globs.
- Dedup decision: checksum-based, with ROMM lookup before upload.
- Non-goals (initial version):
- Background daemon mode.
- Interactive TUI.
- Database/cache service outside local files.

## 3) Assumptions to Validate Early
- ROMM exposes API endpoints for:
- OAuth token auth (`POST /api/token`).
- Hash lookup (`GET /api/roms/by-hash`).
- File upload (`POST /api/roms`).
- Platform discovery (`GET /api/platforms`).
- Upload size/time limits may vary by instance and must be validated in staging.
- `ra_hash` generation may require specialized hashing support (RAHasher-style behavior).

## 4) High-Level Architecture
- `cli` layer: argument parsing, output formatting, exit codes.
- `scanner` layer: resolve files from args (file, dir, glob), filter unsupported entries.
- `checksum` layer: streaming hash computation to avoid high memory usage.
- `checksum-cache` layer: local disk cache for checksum reuse across runs.
- `romm-client` layer: API wrapper (auth, search, upload, retries, errors).
- `workflow` layer: orchestrate `scan -> hash -> exists? -> upload`.
- `config` layer: environment variables + optional config file.
- `logging` layer: plain text and optional JSON output.

## 5) Proposed Project Structure
```text
.
├─ src/
│  ├─ cli.ts
│  ├─ config.ts
│  ├─ workflow/
│  │  └─ process-roms.ts
│  ├─ files/
│  │  └─ discover-files.ts
│  ├─ checksum/
│  │  └─ compute-checksum.ts
│  ├─ cache/
│  │  └─ checksum-cache.ts
│  ├─ romm/
│  │  ├─ client.ts
│  │  ├─ auth.ts
│  │  ├─ search.ts
│  │  └─ upload.ts
│  ├─ output/
│  │  └─ reporter.ts
│  └─ types.ts
├─ test/
│  ├─ unit/
│  └─ integration/
├─ package.json
├─ tsconfig.json
├─ .env.example
└─ README.md
```

## 6) CLI UX Plan
- Command: `romm-uploader <paths...> [options]`
- Argument style:
- Prefer long-form GNU-style options only (no short aliases in v1), e.g. `--upload-file`.
- Use kebab-case for all option names.
- Core options:
- `--base-url <url>` ROMM base URL (or env).
- `--username <user>` and `--password <pass>` (or env) for token acquisition.
- `--platform <value>` target platform (slug by default, or numeric ID).
- `--checksum <algo>` (default computes `sha1`, `md5`, `crc32`; configurable).
- `--cache-enabled <true|false>` enable or disable disk checksum cache (default: `true`).
- `--cache-max-mb <n>` checksum cache size cap in MB (default: `4`).
- `--cache-path <path>` override checksum cache file location.
- `--request-timeout-seconds <n>` HTTP request timeout (default: `60`).
- `--retry-count <n>` retry attempts for transient API/upload failures (default: `0`).
- `--recursive` include nested files when directory path passed.
- `--dry-run` run checksum + existence checks only, no upload.
- `--concurrency <n>` parallel file processing with safe defaults.
- `--json` structured output for scripting/automation.
- `--verbose` debug logging.
- `--list-platforms` print available remote platforms (ID + slug + name) and exit.
- Preferred explicit input options (long-form):
- `--upload-file <path>` (repeatable for multiple files)
- `--upload-dir <path>` (repeatable)
- `--glob <pattern>` (repeatable)
- Exit codes:
- `0`: all files processed successfully (uploaded or skipped).
- `1`: partial/complete failure.
- `2`: invalid usage/config.

## 7) Implementation Phases

### Phase 0 - Discovery and API Contract
- Capture ROMM API contract from docs + OpenAPI:
- `POST /api/token` for bearer token auth.
- `GET /api/platforms` to resolve upload platform ID.
- `GET /api/roms/by-hash` using `crc_hash`, `md5_hash`, `sha1_hash`, `ra_hash`.
- `POST /api/roms` with headers:
- `X-Upload-Platform: <platform_id>`
- `X-Upload-Filename: <filename>`
- multipart form field key must match filename.
- Deliverable: `docs/api-notes.md` with request/response examples and known version caveats.

### Phase 1 - Bootstrap Project
- Initialize Node + TypeScript project.
- Add linting/formatting/testing baseline.
- Add CLI entrypoint wiring (`bin` in `package.json`).
- Deliverable: executable stub CLI that parses args and prints planned actions.

### Phase 2 - File Discovery + Checksum
- Implement path resolution for files/directories/globs.
- Ignore non-files and unreadable paths with warnings.
- Add streaming checksum computation for `sha1`, `md5`, `crc32`.
- Add disk-backed checksum cache:
- key by absolute path.
- validate cache entry by absolute path + file size + modification time.
- if validation fails, recompute and refresh cache entry.
- maintain LRU-style eviction to a configurable MB cap.
- Deliverable: `--dry-run` prints discovered files and checksums.

### Phase 3 - ROMM Client and Existence Check
- Implement authenticated ROMM client with typed responses.
- Add `findByChecksum` via `/api/roms/by-hash` using available computed hashes:
- always send `sha1/md5/crc32`
- include `ra_hash` when available
- Handle transient HTTP failures with retry/backoff.
- Deliverable: `--dry-run` reports `exists` vs `missing` from ROMM.

### Phase 4 - Upload Workflow
- Implement upload for missing ROMs only.
- Resolve platform IDs through `/api/platforms` and map from `--platform` value.
- If `--platform` is numeric, treat as ID.
- If `--platform` is non-numeric, treat as slug (and optionally exact platform name fallback).
- Add per-file result status: `skipped_exists`, `uploaded`, `failed`.
- Prevent duplicate upload races for same checksum in one run.
- Deliverable: end-to-end upload in normal mode.

### Phase 5 - Reliability + DX
- Add concurrency controls and rate-limiting guardrails.
- Improve error taxonomy and actionable messages.
- Add JSON output mode and summary stats.
- Deliverable: stable CLI suitable for bulk imports.

### Phase 6 - Testing + Packaging
- Unit tests: checksum, argument parsing, decision logic.
- Integration tests: ROMM API interactions (mock server and/or staging ROMM).
- Add release scripts and versioning strategy.
- Deliverable: documented install/run flow and CI checks.

## 8) Data and Decision Model
- Per input file, track:
- absolute path
- file size
- file mtime
- checksum algorithm + value
- ROMM lookup result
- final action (`skip/upload/fail`)
- run summary:
- total scanned
- already existing
- uploaded
- failed
- elapsed time

## 9) Error Handling Strategy
- Categorize errors:
- input/config errors (fail-fast)
- checksum errors (mark file failed, continue)
- ROMM network/API errors (retry then fail)
- upload validation errors (fail file, continue)
- Continue processing other files unless a global fatal condition occurs (e.g. auth failure).

## 10) Performance Plan
- Use stream hashing to support large files.
- Configurable bounded concurrency (default e.g. `3`).
- Use disk-backed checksum cache across runs (path + size + mtime validation).
- Apply LRU-style eviction with a small default footprint (e.g. `4 MB`).

## 11) Security Plan
- Read secrets from env variables; avoid passing secrets in shell history when possible.
- Never print secrets in logs.
- Support TLS endpoints; document behavior for self-signed certs if needed.
- Prefer short-lived bearer access token flow over long-lived static credentials.

## 12) Documentation Plan
- README sections:
- prerequisites (`node`, ROMM access)
- install
- auth/config examples
- usage examples (`dry-run`, bulk upload)
- troubleshooting common API failures
- `.env.example` with required config keys.

## 13) Milestones and Acceptance Criteria

### Milestone A - Dry-run working
- Input files resolved.
- Checksums computed.
- ROMM existence check performed.
- No uploads performed in dry-run.

### Milestone B - Upload working
- Missing ROMs uploaded successfully.
- Existing ROMs skipped deterministically.
- Useful summary output and non-zero exit on failures.

### Milestone C - Production-ready baseline
- Test coverage for core logic.
- Documented config and usage.
- Repeatable runs on Linux with stable behavior.

## 14) Decisions and Remaining Questions
- Confirmed decisions:
- Auth method: OAuth bearer via `POST /api/token`.
- Hash existence check: `GET /api/roms/by-hash` with `sha1_hash`, `md5_hash`, `crc_hash`.
- Upload method: `POST /api/roms` with `X-Upload-Platform`, `X-Upload-Filename`, multipart body.
- v1 includes directory recursion + glob expansion.
- v1 continues on per-file failure and returns nonzero exit if any failure occurs.
- v1 includes platform mapping via `--platform` and remote lookup from `/api/platforms`.
- v1 includes platform discovery mode via `--list-platforms`.
- Retry/timeout defaults: `--retry-count 0` and `--request-timeout-seconds 60`, both overridable via CLI.
- v1 includes disk-based checksum cache with invalidation by path + size + mtime and LRU size cap.
