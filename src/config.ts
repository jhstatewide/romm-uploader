export { CliOptions } from './types.js';

/**
 * Configuration management for romm-uploader
 * Handles CLI args and environment variables with proper precedence
 */

import { CliOptions } from './types.js';

/** Default configuration values */
export const defaults = {
  cacheEnabled: true,
  cacheMaxMb: 4,
  authCacheEnabled: true,
  authReauthSkewSeconds: 60,
  requestTimeoutSeconds: 60,
  retryCount: 0,
  concurrency: 3,
} as const;

/** Environment variable names */
const envVars = {
  baseUrl: 'ROMM_BASE_URL',
  username: 'ROMM_USERNAME',
  password: 'ROMM_PASSWORD',
} as const;

/**
 * Resolve configuration from CLI options and environment variables
 * CLI options take precedence over environment variables
 */
export function resolveConfig(cliOptions: Partial<CliOptions>): CliOptions {
  const baseUrl = cliOptions.baseUrl ?? process.env[envVars.baseUrl] ?? '';
  const username = cliOptions.username ?? process.env[envVars.username] ?? '';
  const password = cliOptions.password ?? process.env[envVars.password];

  return {
    // Core connection
    baseUrl,
    username,
    password,

    // Platform
    platform: cliOptions.platform,

    // Input (arrays default to empty)
    paths: cliOptions.paths ?? [],
    uploadFiles: cliOptions.uploadFiles ?? [],
    uploadDirs: cliOptions.uploadDirs ?? [],
    globs: cliOptions.globs ?? [],

    // Checksum
    checksum: cliOptions.checksum ?? [],
    cacheEnabled: cliOptions.cacheEnabled ?? defaults.cacheEnabled,
    cacheMaxMb: cliOptions.cacheMaxMb ?? defaults.cacheMaxMb,
    cachePath: cliOptions.cachePath,

    // Auth
    authCacheEnabled: cliOptions.authCacheEnabled ?? defaults.authCacheEnabled,
    authCachePath: cliOptions.authCachePath,
    authReauthSkewSeconds: cliOptions.authReauthSkewSeconds ?? defaults.authReauthSkewSeconds,

    // Request
    requestTimeoutSeconds: cliOptions.requestTimeoutSeconds ?? defaults.requestTimeoutSeconds,
    retryCount: cliOptions.retryCount ?? defaults.retryCount,

    // Behavior
    recursive: cliOptions.recursive ?? false,
    dryRun: cliOptions.dryRun ?? false,
    concurrency: cliOptions.concurrency ?? defaults.concurrency,

    // Output
    json: cliOptions.json ?? false,
    verbose: cliOptions.verbose ?? false,
    listPlatforms: cliOptions.listPlatforms ?? false,
  };
}

/**
 * Validate configuration and return any errors
 */
export function validateConfig(config: CliOptions): string[] {
  const errors: string[] = [];

  if (!config.baseUrl) {
    errors.push('Missing required option: --base-url (or ROMM_BASE_URL env var)');
  }

  if (!config.username) {
    errors.push('Missing required option: --username (or ROMM_USERNAME env var)');
  }

  // Password is required unless we're just listing platforms (and even then we need auth per PLAN)
  // Per PLAN: "all ROMM API operations require authentication, including --list-platforms"
  // But password may be omitted when a valid cached token exists

  return errors;
}

/**
 * Get default auth cache path based on XDG spec
 */
export function getDefaultAuthCachePath(): string {
  const xdgCacheHome = process.env.XDG_CACHE_HOME;
  if (xdgCacheHome) {
    return `${xdgCacheHome}/romm-uploader/auth-token-cache.json`;
  }
  return `${process.env.HOME ?? '~'}/.cache/romm-uploader/auth-token-cache.json`;
}

/**
 * Get default checksum cache path based on XDG spec
 */
export function getDefaultChecksumCachePath(): string {
  const xdgCacheHome = process.env.XDG_CACHE_HOME;
  if (xdgCacheHome) {
    return `${xdgCacheHome}/romm-uploader/checksum-cache.json`;
  }
  return `${process.env.HOME ?? '~'}/.cache/romm-uploader/checksum-cache.json`;
}
