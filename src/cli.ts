#!/usr/bin/env node
/**
 * RomM Uploader CLI
 * Linux-first TypeScript CLI for uploading ROMs to RomM
 */

import { Command, OptionValues } from 'commander';
import { resolveConfig, validateConfig } from './config.js';
import { CliOptions, FileInfo, ChecksumData } from './types.js';
import { RommClient } from './romm/client.js';
import { Reporter } from './output/reporter.js';
import { discoverFiles } from './files/discover-files.js';
import { computeChecksums } from './checksum/compute-checksum.js';
import { getCachedChecksum, setCachedChecksum } from './cache/checksum-cache.js';

const program = new Command();

program
  .name('romm-uploader')
  .description('Upload ROMs to your RomM instance')
  .version('0.1.0')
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
  .option('--cache-max-mb <n>', 'Checksum cache size cap in MB', parseInt, 4)
  .option('--cache-path <path>', 'Override checksum cache file location')

  // Auth options
  .option('--auth-cache-enabled <true|false>', 'Enable auth token cache', parseBoolean, true)
  .option('--auth-cache-path <path>', 'Override auth token cache file location')
  .option(
    '--auth-reauth-skew-seconds <n>',
    'Refresh/re-auth early window before expiry',
    parseInt,
    60,
  )

  // Request options
  .option('--request-timeout-seconds <n>', 'HTTP request timeout', parseInt, 60)
  .option('--retry-count <n>', 'Retry attempts for transient failures', parseInt, 0)

  // Behavior options
  .option('--recursive', 'Include nested files when directory path passed', false)
  .option('--dry-run', 'Run checksum + existence checks only, no upload', false)
  .option('--concurrency <n>', 'Parallel file processing count', parseInt, 3)

  // Output options
  .option('--json', 'Output structured JSON for scripting', false)
  .option('--verbose', 'Enable detailed plan output (moves emojis to stderr when off)', false)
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
function parseInt(value: string): number {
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
 * Print planned actions based on configuration
 */
function printPlannedActions(config: CliOptions, _verbose: boolean = true): void {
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

/**
 * Handle --dry-run command
 */
async function handleDryRun(config: CliOptions): Promise<void> {
  console.log('🔍 Dry Run Mode - Discovering files, computing checksums, checking existence...\n');

  // Discover files
  const files = await discoverFiles({
    paths: config.paths,
    uploadFiles: config.uploadFiles,
    uploadDirs: config.uploadDirs,
    globs: config.globs,
    recursive: config.recursive,
  });

  if (files.length === 0) {
    console.log('ℹ️  No files found to process.');
    return;
  }

  console.log(`📁 Discovered ${files.length} file(s):\n`);

  // Check if we need to check existence in RomM
  const checkExistence = config.baseUrl && config.username && config.password;
  let client: RommClient | undefined;

  if (checkExistence) {
    client = await createClient(config);
    try {
      await client.authenticate();
      console.log(`🔗 Connected to ${config.baseUrl}\n`);
    } catch (error) {
      console.warn(
        `⚠️  Could not connect to RomM: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      console.warn('   Existence checking will be skipped.\n');
    }
  }

  // Compute checksums with cache support
  const results: Array<{
    file: FileInfo;
    checksums: ChecksumData;
    cached: boolean;
    exists?: boolean;
    romName?: string;
  }> = [];

  for (const file of files) {
    // Check cache first
    const cachedChecksums = await getCachedChecksum(file.absolutePath, file.size, file.mtime, {
      enabled: config.cacheEnabled,
      maxMb: config.cacheMaxMb,
      cachePath: config.cachePath,
    });

    let checksums: ChecksumData;
    let fromCache = false;

    if (cachedChecksums) {
      checksums = cachedChecksums;
      fromCache = true;
      if (config.verbose) {
        console.log(`  💾 Cached: ${file.absolutePath}`);
      }
    } else {
      // Compute checksums
      try {
        checksums = await computeChecksums(file.absolutePath, []);

        // Cache the result
        await setCachedChecksum(
          {
            path: file.absolutePath,
            size: file.size,
            mtime: file.mtime,
            checksums,
          },
          {
            enabled: config.cacheEnabled,
            maxMb: config.cacheMaxMb,
            cachePath: config.cachePath,
          },
        );

        if (config.verbose) {
          console.log(`  ✅ Computed: ${file.absolutePath}`);
        }
      } catch (error) {
        console.error(
          `  ❌ Error: ${file.absolutePath} - ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
        continue;
      }
    }

    // Check existence in RomM
    let exists: boolean | undefined;
    let romName: string | undefined;

    if (client) {
      try {
        const lookup = await client.lookupRomByHash({
          crc32: checksums.crc32,
          md5: checksums.md5,
          sha1: checksums.sha1,
        });

        exists = lookup.exists;
        if (lookup.exists && lookup.rom) {
          romName = lookup.rom.name;
        }
      } catch {
        // Ignore lookup errors
      }
    }

    results.push({ file, checksums, cached: fromCache, exists, romName });
  }

  // Print results
  console.log('\n📊 Results:\n');

  if (config.json) {
    console.log(
      JSON.stringify(
        {
          files: results.map((r) => ({
            path: r.file.absolutePath,
            size: r.file.size,
            cached: r.cached,
            checksums: r.checksums,
            exists: r.exists,
            romName: r.romName,
          })),
          summary: {
            total: results.length,
            fromCache: results.filter((r) => r.cached).length,
            computed: results.filter((r) => !r.cached).length,
            existing: results.filter((r) => r.exists).length,
            new: results.filter((r) => r.exists === false).length,
          },
        },
        null,
        2,
      ),
    );
  } else {
    for (const { file, checksums, cached, exists, romName } of results) {
      console.log(`📄 ${file.absolutePath}`);
      console.log(`   Size: ${(file.size / 1024 / 1024).toFixed(2)} MB`);
      console.log(`   CRC32: ${checksums.crc32}`);
      console.log(`   MD5: ${checksums.md5}`);
      console.log(`   SHA1: ${checksums.sha1}`);
      console.log(`   Source: ${cached ? '💾 Cache' : '🔐 Computed'}`);

      if (exists !== undefined) {
        if (exists) {
          console.log(`   Status: ⏭️  Already exists${romName ? ` (${romName})` : ''}`);
        } else {
          console.log(`   Status: ✅ New file (ready to upload)`);
        }
      }

      console.log('');
    }

    const cached = results.filter((r) => r.cached).length;
    const computed = results.filter((r) => !r.cached).length;
    const existing = results.filter((r) => r.exists).length;
    const newFiles = results.filter((r) => r.exists === false).length;

    console.log(`\n📈 Summary: ${results.length} files total`);
    console.log(`   From cache: ${cached}`);
    console.log(`   Computed: ${computed}`);

    if (checkExistence) {
      console.log(`   Already in RomM: ${existing}`);
      console.log(`   New files: ${newFiles}`);
    }
  }
}

/**
 * Create and initialize RomM client
 */
async function createClient(config: CliOptions): Promise<RommClient> {
  const client = new RommClient({
    baseUrl: config.baseUrl,
    username: config.username,
    password: config.password,
    authCacheEnabled: config.authCacheEnabled,
    authCachePath: config.authCachePath,
    authReauthSkewSeconds: config.authReauthSkewSeconds,
    requestTimeoutSeconds: config.requestTimeoutSeconds,
    retryCount: config.retryCount,
  });

  // Initialize to load cached token
  await client.initialize();

  return client;
}

/**
 * Handle upload workflow
 */
async function handleUpload(config: CliOptions): Promise<void> {
  const log = config.verbose ? console.log : console.error;
  log('🚀 Starting upload workflow...');

  // Print planned actions
  printPlannedActions(config);

  // Initialize client
  const client = await createClient(config);

  try {
    await client.authenticate();
    console.log(`🔗 Connected to ${config.baseUrl}\n`);
  } catch (error) {
    console.error('❌ Failed to connect:', error instanceof Error ? error.message : error);
    process.exit(1);
  }

  // Resolve platform
  let platformId: number;
  try {
    platformId = await client.resolvePlatform(config.platform!);
    console.log(`🎮 Platform: ${config.platform} (ID: ${platformId})\n`);
  } catch (error) {
    console.error('❌ Failed to resolve platform:', error instanceof Error ? error.message : error);
    process.exit(2);
  }

  // Discover files
  console.log('📁 Discovering files...');
  const files = await discoverFiles({
    paths: config.paths,
    uploadFiles: config.uploadFiles,
    uploadDirs: config.uploadDirs,
    globs: config.globs,
    recursive: config.recursive,
  });

  if (files.length === 0) {
    console.log('\nℹ️  No files found to process.');
    process.exit(0);
  }

  console.log(`   Found ${files.length} file(s)\n`);

  // Process files
  const results: Array<{
    file: (typeof files)[0];
    status: 'skipped_exists' | 'uploaded' | 'failed';
    error?: string;
    romName?: string;
  }> = [];

  const uploadedChecksums = new Set<string>(); // Track uploaded checksums to prevent duplicates

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const progress = `[${i + 1}/${files.length}]`;

    console.log(`${progress} Processing: ${file.absolutePath}`);

    try {
      // Get checksums (from cache or compute)
      let checksums = await getCachedChecksum(file.absolutePath, file.size, file.mtime, {
        enabled: config.cacheEnabled,
        maxMb: config.cacheMaxMb,
        cachePath: config.cachePath,
      });

      if (!checksums) {
        if (config.verbose) {
          console.log('   Computing checksums...');
        }
        checksums = await computeChecksums(file.absolutePath, []);

        await setCachedChecksum(
          {
            path: file.absolutePath,
            size: file.size,
            mtime: file.mtime,
            checksums,
          },
          {
            enabled: config.cacheEnabled,
            maxMb: config.cacheMaxMb,
            cachePath: config.cachePath,
          },
        );
      }

      // Check for duplicate in this run
      const checksumKey = checksums.sha1;
      if (uploadedChecksums.has(checksumKey)) {
        console.log('   ⏭️  Skipped (duplicate in this run)');
        results.push({ file, status: 'skipped_exists' });
        continue;
      }

      // Check existence in RomM
      if (config.verbose) {
        console.log('   Checking existence in RomM...');
      }

      const lookup = await client.lookupRomByHash({
        crc32: checksums.crc32,
        md5: checksums.md5,
        sha1: checksums.sha1,
      });

      if (lookup.exists) {
        console.log(`   ⏭️  Already exists: ${lookup.rom?.name ?? 'Unknown ROM'}`);
        results.push({ file, status: 'skipped_exists', romName: lookup.rom?.name });
        uploadedChecksums.add(checksumKey);
        continue;
      }

      // Upload file
      const filename = file.absolutePath.split('/').pop()!;

      console.log(`   Uploading...`);

      await client.uploadRom({
        filePath: file.absolutePath,
        platformId,
        filename,
      });

      console.log('   ✅ Uploaded successfully');
      results.push({ file, status: 'uploaded' });
      uploadedChecksums.add(checksumKey);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      console.log(`   ❌ Failed: ${errorMsg}`);
      results.push({ file, status: 'failed', error: errorMsg });
    }
  }

  // Print summary
  console.log('\n' + '='.repeat(50));
  console.log('📊 Upload Summary');
  console.log('='.repeat(50));

  const uploaded = results.filter((r) => r.status === 'uploaded').length;
  const skipped = results.filter((r) => r.status === 'skipped_exists').length;
  const failed = results.filter((r) => r.status === 'failed').length;

  if (config.json) {
    console.log(JSON.stringify({ uploaded, skipped, failed }));
    process.exit(0);
  }

  console.log(`\nTotal files: ${results.length}`);
  console.log(`Uploaded: ${uploaded}, Skipped: ${skipped}, Failed: ${failed}`);

  if (config.json) {
    console.log(
      '\n' +
        JSON.stringify(
          {
            summary: {
              total: results.length,
              uploaded,
              skipped,
              failed,
            },
            files: results.map((r) => ({
              path: r.file.absolutePath,
              status: r.status,
              error: r.error,
              romName: r.romName,
            })),
          },
          null,
          2,
        ),
    );
  }

  if (failed > 0) {
    process.exit(1);
  }
}

/**
 * Handle --list-platforms command
 */
async function handleListPlatforms(config: CliOptions): Promise<void> {
  const reporter = new Reporter({ json: config.json, verbose: config.verbose });

  const client = await createClient(config);

  // Check if we need to authenticate (no valid cached token)
  if (!config.password) {
    console.error('❌ Password required. Use --password or ROMM_PASSWORD env var.');
    console.error('   (Cached tokens are not yet supported for this operation)');
    process.exit(2);
  }

  try {
    await client.authenticate();
    const platforms = await client.getPlatforms();
    reporter.reportPlatforms(platforms);
  } catch (error) {
    console.error('❌ Failed to list platforms:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  const hasHelpFlag = rawArgs.includes('--help') || rawArgs.includes('-h');
  if (hasHelpFlag) {
    if (rawArgs.length === 1) {
      // Only flag present -> let commander show full help
      program.help();
      process.exit(0);
    } else {
      // Help flag among other args -> concise usage
      console.log('Usage: romm-uploader [options] <paths...>');
      console.log('Upload ROMs to your RomM instance.');
      console.log('Options:');
      console.log('-h, --help        Show help (concise)');
      process.exit(0);
    }
  }
  program.parse();
  const paths = program.args;
  const opts = program.opts();
  const config = convertOptions(opts, paths);

  // Validate configuration
  // Note: dry-run doesn't require RomM connection credentials
  if (!config.dryRun) {
    const errors = validateConfig(config);
    if (errors.length > 0) {
      console.error('❌ Configuration errors:');
      errors.forEach((err) => console.error(`  - ${err}`));
      process.exit(2);
    }
  } else {
    // For dry-run, only check that we have files to process
    const hasFiles =
      config.paths.length > 0 ||
      config.uploadFiles.length > 0 ||
      config.uploadDirs.length > 0 ||
      config.globs.length > 0;

    if (!hasFiles) {
      console.error(
        '❌ No files specified. Provide paths, --upload-file, --upload-dir, or --glob.',
      );
      process.exit(2);
    }
  }

  // Handle --list-platforms (no password validation needed here, handled in function)
  if (config.listPlatforms) {
    await handleListPlatforms(config);
    process.exit(0);
  }

  // Handle --dry-run
  if (config.dryRun) {
    await handleDryRun(config);
    process.exit(0);
  }

  // Validate upload-specific requirements
  if (!config.platform) {
    console.error('❌ --platform is required for upload operations.');
    console.error('   Use --list-platforms to see available platforms.');
    process.exit(2);
  }

  if (!config.password) {
    console.error('❌ Password required. Use --password or ROMM_PASSWORD env var.');
    process.exit(2);
  }

  // Handle upload
  await handleUpload(config);
  process.exit(0);
}

// Run main function
main().catch((error) => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});
