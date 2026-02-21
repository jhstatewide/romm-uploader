#!/usr/bin/env node
/**
 * RomM Uploader CLI
 * Linux-first TypeScript CLI for uploading ROMs to RomM
 */

import { Command, OptionValues } from 'commander';
import { createRequire } from 'node:module';
import { resolveConfig, validateConfig } from './config.js';
import { CliOptions } from './types.js';
import { Reporter } from './output/reporter.js';
import { createClient } from './workflow/create-client.js';
import { runDryMode } from './workflow/run-dry.js';
import { runUploadMode } from './workflow/run-upload.js';

const program = new Command();
const require = createRequire(import.meta.url);
const packageJson = require('../package.json') as { version: string };

program
  .name('romm-uploader')
  .description('Upload ROMs to your RomM instance')
  .version(packageJson.version)
  .argument('[paths...]', 'ROM file or directory paths to process')

  // Core connection options
  .option('--base-url <url>', 'ROMM base URL (or ROMM_BASE_URL env var)')
  .option('--username <user>', 'ROMM username (or ROMM_USERNAME env var)')
  .option('--password <pass>', 'ROMM password (or ROMM_PASSWORD env var)')

  // Platform options
  .option('--platform <value>', 'Target platform (slug, name, or numeric ID)')

  // Explicit input options
  .option('--upload-file <path>', 'Upload a specific file (repeatable)', collect, [])
  .option('--upload-dir <path>', 'Upload all files in directory (repeatable)', collect, [])
  .option('--glob <pattern>', 'Upload files matching glob pattern (repeatable)', collect, [])

  // Checksum options
  .option('--checksum <algo>', 'Additional hash algorithm for reporting (repeatable)', collect, [])
  .option('--cache-enabled <true|false>', 'Enable disk checksum cache', parseBoolean, true)
  .option('--cache-max-mb <n>', 'Checksum cache size cap in MB', parseInteger, 4)
  .option('--cache-path <path>', 'Override checksum cache file location')

  // Auth options
  .option('--auth-cache-enabled <true|false>', 'Enable auth token cache', parseBoolean, true)
  .option('--auth-cache-path <path>', 'Override auth token cache file location')
  .option(
    '--auth-reauth-skew-seconds <n>',
    'Refresh/re-auth early window before expiry',
    parseInteger,
    60,
  )

  // Request options
  .option('--request-timeout-seconds <n>', 'HTTP request timeout', parseInteger, 60)
  .option('--retry-count <n>', 'Retry attempts for transient failures', parseInteger, 0)

  // Behavior options
  .option('--recursive', 'Include nested files when directory path passed', false)
  .option('--dry-run', 'Run checksum + existence checks only, no upload', false)
  .option('--concurrency <n>', 'Parallel file processing count', parseInteger, 3)

  // Output options
  .option('--json', 'Output structured JSON for scripting', false)
  .option('--verbose', 'Enable detailed operational output', false)
  .option('--list-platforms', 'Print available platforms and exit', false);

/**
 * Collect multiple option values into an array
 */
function collect(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}

/**
 * Parse boolean option value
 */
function parseBoolean(value: string): boolean {
  return value.toLowerCase() === 'true';
}

/**
 * Parse integer option value
 */
function parseInteger(value: string): number {
  return Number.parseInt(value, 10);
}

/**
 * Convert Commander options to our CliOptions format
 */
function convertOptions(opts: OptionValues, paths: string[]): CliOptions {
  return resolveConfig({
    baseUrl: opts.baseUrl,
    username: opts.username,
    password: opts.password,
    platform: opts.platform,
    paths,
    uploadFiles: opts.uploadFile,
    uploadDirs: opts.uploadDir,
    globs: opts.glob,
    checksum: opts.checksum,
    cacheEnabled: opts.cacheEnabled,
    cacheMaxMb: opts.cacheMaxMb,
    cachePath: opts.cachePath,
    authCacheEnabled: opts.authCacheEnabled,
    authCachePath: opts.authCachePath,
    authReauthSkewSeconds: opts.authReauthSkewSeconds,
    requestTimeoutSeconds: opts.requestTimeoutSeconds,
    retryCount: opts.retryCount,
    recursive: opts.recursive,
    dryRun: opts.dryRun,
    concurrency: opts.concurrency,
    json: opts.json,
    verbose: opts.verbose,
    listPlatforms: opts.listPlatforms,
  });
}

/**
 * Handle --list-platforms command
 */
async function handleListPlatforms(config: CliOptions): Promise<number> {
  const reporter = new Reporter({ json: config.json, verbose: config.verbose });
  const client = await createClient(config);

  try {
    const platforms = await client.getPlatforms();
    reporter.reportPlatforms(platforms);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('Password required for authentication')) {
      console.error(
        'error: password required (--password or ROMM_PASSWORD) unless a valid auth cache token exists',
      );
      return 2;
    }
    console.error('error: failed to list platforms:', message);
    return 1;
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  program.parse();
  const paths = program.args;
  const opts = program.opts();
  const config = convertOptions(opts, paths);

  if (!config.dryRun) {
    const errors = validateConfig(config);
    if (errors.length > 0) {
      console.error('error: configuration invalid:');
      errors.forEach((err) => console.error(`  - ${err}`));
      process.exit(2);
    }
  } else {
    const hasFiles =
      config.paths.length > 0 ||
      config.uploadFiles.length > 0 ||
      config.uploadDirs.length > 0 ||
      config.globs.length > 0;

    if (!hasFiles) {
      console.error('error: no files specified (use paths, --upload-file, --upload-dir, or --glob)');
      process.exit(2);
    }
  }

  if (config.listPlatforms) {
    process.exit(await handleListPlatforms(config));
  }

  if (config.dryRun) {
    process.exit(await runDryMode(config));
  }

  if (!config.platform) {
    console.error('error: --platform is required for upload');
    console.error('hint: use --list-platforms');
    process.exit(2);
  }

  if (!config.password) {
    console.error('error: password required (--password or ROMM_PASSWORD)');
    process.exit(2);
  }

  process.exit(await runUploadMode(config));
}

main().catch((error) => {
  console.error('error: fatal:', error);
  process.exit(1);
});
