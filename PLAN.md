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
- Network protocol: both `http://` and `https://` ROMM base URLs are supported (HTTPS is recommended but not required).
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
- `--base-url <url>` ROMM base URL (or env `ROMM_BASE_URL`).
- `--username <user>` and `--password <pass>` (or env `ROMM_USERNAME` and `ROMM_PASSWORD`) for token acquisition.
- `--platform <value>` target platform (slug by default, or numeric ID).
- `--checksum <algo>` add one or more extra hashes for reporting/debug (repeatable); required ROMM hashes remain mandatory and always computed.
- `--cache-enabled <true|false>` enable or disable disk checksum cache (default: `true`).
- `--cache-max-mb <n>` checksum cache size cap in MB (default: `4`).
- `--cache-path <path>` override checksum cache file location.
- `--auth-cache-enabled <true|false>` enable or disable auth token cache (default: `true`).
- `--auth-cache-path <path>` override auth token cache file location.
- `--auth-reauth-skew-seconds <n>` refresh/re-auth early window before expiry (default: `60`).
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
- Input precedence and merge behavior:
- positional `<paths...>` and explicit input flags can be mixed in the same command.
- all discovered inputs are merged into a single candidate set.
- candidate files are normalized to absolute real paths, then deduplicated by real path.
- when duplicates occur, keep first occurrence and (when `--verbose`) log a dedupe notice.
- stable processing order:
- positional `<paths...>` (in user-provided order)
- `--upload-file` values (in user-provided order)
- expanded files from `--upload-dir` (sorted)
- expanded files from `--glob` (sorted)
- invalid/unreadable inputs are treated as input errors; mixed input styles are not an error.
- future option: `--strict-inputs` may be added to reject mixed positional + explicit styles.
- Exit codes:
- `0`: all files processed successfully (uploaded or skipped).
- `1`: partial/complete failure.
- `2`: invalid usage/config.
- Env/config precedence:
- CLI options override environment variables.
- Environment variables provide defaults for non-interactive usage and automation.
- default auth cache location (Linux):
- use `$XDG_CACHE_HOME/romm-uploader/auth-token-cache.json` when `XDG_CACHE_HOME` is set.
- otherwise use `~/.cache/romm-uploader/auth-token-cache.json`.
- Auth requirement by mode:
- all ROMM API operations require authentication, including `--list-platforms`.
- `--dry-run` requires auth because it performs remote existence checks.
- upload mode requires auth for lookup + upload operations.
- missing required auth config is an invalid usage/config error (`exit 2`), except password may be omitted when a valid cached token exists for the resolved `base_url + username`.
- `ROMM_USERNAME`/`--username` is always required for auth identity resolution; auth cache lookup is not attempted without a resolved username.
- Platform requirement by mode:
- `--platform` is required for any operation that performs uploads.
- `--platform` is not required for `--list-platforms`.
- `--platform` is optional for `--dry-run` (existence-check only).
- when required and missing, return invalid usage/config (`exit 2`).
- Hash requirement by mode:
- for file-processing workflows (`--dry-run` and upload), checksums are always computed before remote existence checks.
- upload attempts are allowed only after required hashes are computed successfully for the file.
- if required hash computation fails for a file, mark file as failed and skip upload for that file.
- `--checksum` may add extra computed hashes for reporting/debug purposes, but does not disable required ROMM lookup hashes.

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
- compute `sha1`, `md5`, and `crc32` for every candidate file in file-processing workflows.
- Add disk-backed checksum cache:
- key by absolute path.
- validate cache entry by absolute path + file size + modification time.
- if validation fails, recompute and refresh cache entry.
- maintain LRU-style eviction to a configurable MB cap.
- Deliverable: `--dry-run` prints discovered files and checksums.

### Phase 3 - ROMM Client and Existence Check
- Implement authenticated ROMM client with typed responses.
- Implement auth token cache:
- cache key should include base URL + username.
- persist token metadata (`access_token`, token type, expiry timestamp).
- on startup, reuse cached token when not expired (with configurable early-expiry skew).
- if token is missing/expired/invalid (401), re-auth via `POST /api/token`, then refresh cache.
- write cache file with owner-only permissions where possible (`0600` on Linux).
- token cache validity model:
- cache key: `base_url + username`.
- cache value fields: `access_token`, `token_type`, `expires_at_epoch_ms`, `issued_at_epoch_ms`.
- expiry source: if token response includes `expires_in`, compute `expires_at` from current time.
- if token response does not include a usable expiry value, treat token as process-memory only (do not persist to disk cache).
- reuse rule: token is reusable only when `now < (expires_at - reauth_skew_seconds)`.
- 401 handling: allow one forced re-auth and one request retry; if retry also returns 401, fail auth for the run.
- clock-skew/invalid expiry safety: non-positive or invalid expiry values are treated as immediately expired.
- persistence safety: write auth cache atomically (temporary file + rename), and ignore/recover from malformed cache content by re-authing.
- multi-process behavior: last-writer-wins is acceptable for v1; reads must tolerate concurrent cache updates.
- Add `findByChecksum` via `/api/roms/by-hash` using available computed hashes:
- always send `sha1/md5/crc32`
- include `ra_hash` when available
- do not perform remote existence checks for files missing required hash values.
- Handle transient HTTP failures with retry/backoff.
- retry policy for ROMM requests:
- retries apply only when `--retry-count > 0`.
- retry on network/transport errors and HTTP statuses: `408`, `429`, `500`, `502`, `503`, `504`.
- do not retry other `4xx` responses (except `408`/`429`).
- `401` is handled by auth re-auth flow (single forced re-auth + single retry), not by generic retry loop.
- backoff: exponential delay `500ms * 2^attempt`, capped at `5000ms`, with small jitter.
- Deliverable: `--dry-run` reports `exists` vs `missing` from ROMM.

### Phase 4 - Upload Workflow
- Implement upload for missing ROMs only.
- Resolve platform IDs through `/api/platforms` and map from `--platform` value.
- enforce `--platform` presence before any upload attempt.
- enforce required checksum presence before any upload attempt.
- If `--platform` is numeric, treat as ID.
- If `--platform` is non-numeric, resolve in this order:
- exact slug match (case-sensitive).
- exact platform name match (case-insensitive).
- if multiple name matches are found, fail as ambiguous and require numeric ID.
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
- Support both HTTP and HTTPS endpoints; HTTPS is recommended but not required for local/trusted networks.
- For HTTPS, document behavior for self-signed certs if needed.
- Prefer short-lived bearer access token flow over long-lived static credentials.
- Cache short-lived bearer tokens on disk to reduce repeated logins, but never cache username/password.

## 12) Documentation Plan
- README sections:
- prerequisites (`node`, ROMM access)
- install
- auth/config examples
- explicit env var reference (`ROMM_BASE_URL`, `ROMM_USERNAME`, `ROMM_PASSWORD`)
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
- Base URL protocol: both `http://` and `https://` are supported; HTTPS is optional.
- Auth behavior: token cache enabled by default; CLI reuses valid cached token and only re-auths when needed.
- Config source: `ROMM_BASE_URL`, `ROMM_USERNAME`, `ROMM_PASSWORD` are supported environment variables.
- Hash existence check: `GET /api/roms/by-hash` with `sha1_hash`, `md5_hash`, `crc_hash`.
- Hash policy: `sha1`, `md5`, and `crc32` are always computed for file-processing workflows before existence check/upload.
- Upload method: `POST /api/roms` with `X-Upload-Platform`, `X-Upload-Filename`, multipart body.
- v1 includes directory recursion + glob expansion.
- v1 continues on per-file failure and returns nonzero exit if any failure occurs.
- v1 includes platform mapping via `--platform` and remote lookup from `/api/platforms`.
- `--platform` is mandatory for upload workflows and optional for non-upload operations.
- v1 includes platform discovery mode via `--list-platforms`.
- Retry/timeout defaults: `--retry-count 0` and `--request-timeout-seconds 60`, both overridable via CLI.
- v1 includes disk-based checksum cache with invalidation by path + size + mtime and LRU size cap.
