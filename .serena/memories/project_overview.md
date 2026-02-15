Purpose: Linux-first TypeScript CLI for uploading ROM files to RomM (self-hosted ROM manager).
Tech stack: Node.js 18+, TypeScript, native ESM (type=module), Vitest, ESLint v9, Prettier.
Structure: src/cli.ts, src/config.ts, src/types.ts, plus src/files, src/checksum, src/cache, src/romm, src/output, src/workflow.
Runtime conventions: use fetch API with AbortController, handle API auth/re-auth in romm client. Exit codes: 0 success, 1 runtime failure, 2 config/usage error.