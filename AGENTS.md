# Agent Instructions for romm-uploader

## Project Overview

Linux-first TypeScript CLI for uploading ROMs to RomM (a self-hosted ROM manager).
- Node.js 18+ with native ESM (`"type": "module"`)
- Uses Vitest for testing, ESLint v9 + Prettier for linting/formatting

## Build/Test Commands

```bash
# Install dependencies
npm install

# Build TypeScript to dist/
npm run build

# Development (run without build)
npm run dev -- --help

# Testing
npm test                    # Run all tests
npm run test:watch          # Watch mode
npx vitest run src/config.test.ts      # Single test file
npx vitest run -t "should use defaults" # Single test by name

# Linting & Formatting
npm run lint               # Check linting
npm run lint:fix           # Auto-fix linting issues
npm run format             # Auto-format code
npm run format:check       # Check formatting without fixing
npm run typecheck          # TypeScript check without emit

# Run CLI
node dist/cli.js --help
```

## Code Style Guidelines

### TypeScript Configuration
- Target: ES2022, Module: NodeNext
- Strict mode enabled
- Import paths must use `.js` extension (e.g., `import { X } from './file.js'`)
- All files use ESM (`import`/`export`)

### Imports
- Use `import` syntax (ESM only)
- Always include `.js` extension for relative imports: `from './config.js'`
- Group imports: external deps first, then internal modules
- Use `import type` when importing only types

### Formatting (Prettier)
- Semicolons: required
- Single quotes
- Trailing commas: all
- Print width: 100
- Tab width: 2 (spaces, not tabs)

### Naming Conventions
- `camelCase` for variables, functions, methods
- `PascalCase` for classes, interfaces, types
- `kebab-case` for CLI options and filenames
- Private class members: prefix with `_` (e.g., `_privateMethod()`)
- Unused parameters: prefix with `_` (e.g., `_unused`)

### Types
- Explicit return types on exported functions (ESLint warns on these)
- No `any` type allowed (ESLint error)
- Define interfaces in `src/types.ts` for shared types
- Use optional chaining (`?.`) and nullish coalescing (`??`)

### Error Handling
- Use `try/catch` with proper error typing
- User-friendly error messages with emoji prefixes (❌, ✅, ℹ️)
- Exit codes: 0=success, 1=failure, 2=config error
- Console output for CLI errors (not throwing to uncaught handler)

### Testing
- Use Vitest with globals enabled
- Test files: `*.test.ts` in `test/` or `src/`
- Naming: `describe('module', () => { it('should do X', () => {}) })`
- Mock environment variables in beforeEach/afterEach

### ESLint Rules
- `@typescript-eslint/explicit-function-return-type`: warn
- `@typescript-eslint/no-unused-vars`: error (ignore `_prefixed`)
- `@typescript-eslint/no-explicit-any`: error
- Unused locals/parameters disabled (WIP code often needs this)

## File Organization

```
src/
├── cli.ts                 # Entry point (Commander CLI)
├── config.ts              # Configuration resolution & validation
├── types.ts               # All shared TypeScript interfaces
├── files/                 # File discovery
├── checksum/              # Hash computation
├── cache/                 # Checksum caching
├── romm/                  # API client
├── output/                # Reporter/output formatting
└── workflow/              # Orchestration logic
```

## Common Patterns

### Adding a new CLI option
1. Add to `src/cli.ts` program.option()
2. Add to `CliOptions` interface in `src/types.ts`
3. Handle in `convertOptions()` function
4. Set default in `src/config.ts` defaults object

### Making API calls
- Use native `fetch()` (Node 18+)
- Use `AbortController` for timeouts
- Handle 401 with automatic re-authentication
- See `src/romm/client.ts` for examples

### Writing tests
```typescript
import { describe, it, expect } from 'vitest';
import { myFunction } from '../src/module.js';

describe('module', () => {
  it('should work', () => {
    expect(myFunction()).toBe(true);
  });
});
```

## Exit Codes
- `0`: Success
- `1`: Runtime failure (API errors, file not found, etc.)
- `2`: Configuration/usage error (missing required args)

## Test Server

A disposable RomM test server is available in `test-romm-server/docker-compose.yml`:

```bash
cd test-romm-server
docker-compose up -d
```

**Default test credentials:**
- URL: `http://localhost:3000`
- Username: `admin`
- Password: `adminadmin`

Copy `.env.example` to `.env` to add your own API keys for metadata providers.

## Notes
- Do not commit `.env` files
- Run `npm run format` before committing

## Important Operational Notes
- Lean heavily on the Serena tools for exploring and editing the codebase
- If serena doesn't work, prefer tilth tools. 
- The built in edit tool doesn't work very well, that's why we should avoid it.
- If you aren't sure about something, research with the searxng web search or the context7 tool. Both are invaluable.

## ROMM Integrated Documentation
API Reference
RomM provides a comprehensive REST API that allows you to programmatically interact with your RomM instance. Most API endpoints are authenticated and follow RESTful conventions.

Interactive Documentation
RomM automatically generates interactive API documentation using OpenAPI (Swagger). You can access the interactive API docs directly from your running instance:

Swagger UI: Available at http://your-instance:3000/api/docs
ReDoc: Available at http://your-instance:3000/api/redoc

These interactive docs allow you to:

* Browse all available endpoints
* View request/response schemas
* Test API calls directly from your browser
* Understand authentication requirements
* Download the OpenAPI specification

## Browser Automation

Use `agent-browser` for web automation. Run `agent-browser --help` for all commands.

Core workflow:
1. `agent-browser open <url>` - Navigate to page
2. `agent-browser snapshot -i` - Get interactive elements with refs (@e1, @e2)
3. `agent-browser click @e1` / `fill @e2 "text"` - Interact using refs
4. Re-snapshot after page changes
