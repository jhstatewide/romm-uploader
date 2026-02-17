/**
 * Print planned actions based on configuration
 */

import type { CliOptions } from '../types.js';

export function printPlannedActions(config: CliOptions, _verbose: boolean = true): void {
  console.log('\n📋 Planned Actions:');
  console.log('==================\n');

  // Connection info
  console.log(`🔗 Base URL: ${config.baseUrl || '(not set - will error)'}`);
  console.log(`👤 Username: ${config.username || '(not set - will error)'}`);
  console.log(
    `🔑 Password: ${config.password ? '(provided)' : '(not set - will use cached token if available)'}`,
  );

  // Platform
  if (config.platform) {
    console.log(`🎮 Platform: ${config.platform}`);
  } else if (config.listPlatforms) {
    console.log('📋 Mode: List platforms');
  } else {
    console.log('🎮 Platform: (not set - will error for upload operations)');
  }

  // Input sources
  console.log('\n📁 Input Sources:');
  if (config.paths.length > 0) {
    console.log(`  Positional paths (${config.paths.length}):`);
    config.paths.forEach((p: string) => console.log(`    - ${p}`));
  }
  if (config.uploadFiles.length > 0) {
    console.log(`  --upload-file (${config.uploadFiles.length}):`);
    config.uploadFiles.forEach((p: string) => console.log(`    - ${p}`));
  }
  if (config.uploadDirs.length > 0) {
    console.log(`  --upload-dir (${config.uploadDirs.length}):`);
    config.uploadDirs.forEach((p: string) => console.log(`    - ${p}`));
  }
  if (config.globs.length > 0) {
    console.log(`  --glob (${config.globs.length}):`);
    config.globs.forEach((p: string) => console.log(`    - ${p}`));
  }

  if (
    config.paths.length === 0 &&
    config.uploadFiles.length === 0 &&
    config.uploadDirs.length === 0 &&
    config.globs.length === 0 &&
    !config.listPlatforms
  ) {
    console.log('  (none - will error)');
  }

  // Checksum settings
  console.log('\n🔐 Checksum Settings:');
  console.log(`  Cache enabled: ${config.cacheEnabled}`);
  console.log(`  Cache max MB: ${config.cacheMaxMb}`);
  if (config.cachePath) {
    console.log(`  Cache path: ${config.cachePath}`);
  }
  if (config.checksum.length > 0) {
    console.log(`  Additional algorithms: ${config.checksum.join(', ')}`);
  }

  // Auth settings
  console.log('\n🔒 Auth Settings:');
  console.log(`  Auth cache enabled: ${config.authCacheEnabled}`);
  if (config.authCachePath) {
    console.log(`  Auth cache path: ${config.authCachePath}`);
  }
  console.log(`  Re-auth skew: ${config.authReauthSkewSeconds}s`);

  // Request settings
  console.log('\n🌐 Request Settings:');
  console.log(`  Timeout: ${config.requestTimeoutSeconds}s`);
  console.log(`  Retry count: ${config.retryCount}`);

  // Behavior
  console.log('\n⚙️  Behavior:');
  console.log(`  Recursive: ${config.recursive}`);
  console.log(`  Dry run: ${config.dryRun}`);
  console.log(`  Concurrency: ${config.concurrency}`);

  // Output
  console.log('\n📤 Output:');
  console.log(`  JSON mode: ${config.json}`);
  console.log(`  Verbose: ${config.verbose}`);

  console.log('\n==================\n');
}
