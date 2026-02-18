/**
 * Print planned actions based on configuration
 */

import type { CliOptions } from '../types.js';

export function printPlannedActions(config: CliOptions): void {
  process.stderr.write('\nplan:\n');

  // Connection info
  process.stderr.write(`base_url=${config.baseUrl || '(not set)'}\n`);
  process.stderr.write(`username=${config.username || '(not set)'}\n`);
  process.stderr.write(
    `Password: ${config.password ? '(provided)' : '(not set; cached token may be used if available)'}`,
  );
  process.stderr.write('\n');

  // Platform
  if (config.platform) {
    process.stderr.write(`platform=${config.platform}\n`);
  } else if (config.listPlatforms) {
    process.stderr.write('mode=list-platforms\n');
  } else {
    process.stderr.write('platform=(not set)\n');
  }

  // Input sources
  process.stderr.write('inputs:\n');
  if (config.paths.length > 0) {
    process.stderr.write(`  paths=${config.paths.length}\n`);
    config.paths.forEach((p: string) => process.stderr.write(`    ${p}\n`));
  }
  if (config.uploadFiles.length > 0) {
    process.stderr.write(`  upload_file=${config.uploadFiles.length}\n`);
    config.uploadFiles.forEach((p: string) => process.stderr.write(`    ${p}\n`));
  }
  if (config.uploadDirs.length > 0) {
    process.stderr.write(`  upload_dir=${config.uploadDirs.length}\n`);
    config.uploadDirs.forEach((p: string) => process.stderr.write(`    ${p}\n`));
  }
  if (config.globs.length > 0) {
    process.stderr.write(`  glob=${config.globs.length}\n`);
    config.globs.forEach((p: string) => process.stderr.write(`    ${p}\n`));
  }

  if (
    config.paths.length === 0 &&
    config.uploadFiles.length === 0 &&
    config.uploadDirs.length === 0 &&
    config.globs.length === 0 &&
    !config.listPlatforms
  ) {
    process.stderr.write('  (none)\n');
  }

  // Checksum settings
  process.stderr.write('checksum:\n');
  process.stderr.write(`  cache_enabled=${config.cacheEnabled}\n`);
  process.stderr.write(`  cache_max_mb=${config.cacheMaxMb}\n`);
  if (config.cachePath) {
    process.stderr.write(`  cache_path=${config.cachePath}\n`);
  }
  if (config.checksum.length > 0) {
    process.stderr.write(`  additional=${config.checksum.join(', ')}\n`);
  }

  // Auth settings
  process.stderr.write('auth:\n');
  process.stderr.write(`  cache_enabled=${config.authCacheEnabled}\n`);
  if (config.authCachePath) {
    process.stderr.write(`  cache_path=${config.authCachePath}\n`);
  }
  process.stderr.write(`  reauth_skew_seconds=${config.authReauthSkewSeconds}\n`);

  // Request settings
  process.stderr.write('request:\n');
  process.stderr.write(`  timeout_seconds=${config.requestTimeoutSeconds}\n`);
  process.stderr.write(`  retry_count=${config.retryCount}\n`);

  // Behavior
  process.stderr.write('behavior:\n');
  process.stderr.write(`  recursive=${config.recursive}\n`);
  process.stderr.write(`  dry_run=${config.dryRun}\n`);
  process.stderr.write(`  concurrency=${config.concurrency}\n`);

  // Output
  process.stderr.write('output:\n');
  process.stderr.write(`  json=${config.json}\n`);
  process.stderr.write(`  verbose=${config.verbose}\n`);
}
