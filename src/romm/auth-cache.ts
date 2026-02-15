/**
 * Authentication token cache
 * Persists tokens to disk for reuse across runs
 */

import { AuthTokenCache } from '../types.js';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { dirname } from 'path';

export interface AuthCacheOptions {
  enabled: boolean;
  cachePath?: string;
  reauthSkewSeconds: number;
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

interface CacheEntry {
  accessToken: string;
  tokenType: string;
  expiresAtEpochMs: number;
  issuedAtEpochMs: number;
}

interface CacheData {
  [key: string]: CacheEntry;
}

/**
 * Generate cache key from base URL and username
 */
function getCacheKey(baseUrl: string, username: string): string {
  return `${baseUrl}:${username}`;
}

/**
 * Load cache from disk
 */
async function loadCache(cachePath: string): Promise<CacheData> {
  try {
    if (!existsSync(cachePath)) {
      return {};
    }

    const data = await readFile(cachePath, 'utf-8');
    return JSON.parse(data);
  } catch {
    // If cache is corrupt, start fresh
    return {};
  }
}

/**
 * Save cache to disk atomically
 */
async function saveCache(cachePath: string, data: CacheData): Promise<void> {
  try {
    const dir = dirname(cachePath);
    if (!existsSync(dir)) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
    }

    // Write to temp file then rename for atomic operation
    const tempPath = `${cachePath}.tmp`;
    await writeFile(tempPath, JSON.stringify(data, null, 2), { mode: 0o600 });
    
    // Rename is atomic on POSIX systems
    const { rename } = await import('fs/promises');
    await rename(tempPath, cachePath);
  } catch (error) {
    console.warn(`⚠️  Warning: Failed to save auth cache: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Get cached token if valid
 */
export async function getCachedToken(
  baseUrl: string,
  username: string,
  options: AuthCacheOptions,
): Promise<AuthTokenCache | null> {
  if (!options.enabled) return null;

  const cachePath = options.cachePath ?? getDefaultAuthCachePath();
  const cache = await loadCache(cachePath);
  const key = getCacheKey(baseUrl, username);
  const entry = cache[key];

  if (!entry) return null;

  // Check if token is still valid (with skew)
  const now = Date.now();
  const validUntil = entry.expiresAtEpochMs - (options.reauthSkewSeconds * 1000);

  if (now >= validUntil) {
    // Token expired or will expire soon
    return null;
  }

  return {
    accessToken: entry.accessToken,
    tokenType: entry.tokenType,
    expiresAtEpochMs: entry.expiresAtEpochMs,
    issuedAtEpochMs: entry.issuedAtEpochMs,
  };
}

/**
 * Store token in cache
 */
export async function setCachedToken(
  baseUrl: string,
  username: string,
  token: AuthTokenCache,
  options: AuthCacheOptions,
): Promise<void> {
  if (!options.enabled) return;

  const cachePath = options.cachePath ?? getDefaultAuthCachePath();
  const cache = await loadCache(cachePath);
  const key = getCacheKey(baseUrl, username);

  cache[key] = {
    accessToken: token.accessToken,
    tokenType: token.tokenType,
    expiresAtEpochMs: token.expiresAtEpochMs,
    issuedAtEpochMs: token.issuedAtEpochMs,
  };

  await saveCache(cachePath, cache);
}

/**
 * Clear cached token
 */
export async function clearCachedToken(
  baseUrl: string,
  username: string,
  options: AuthCacheOptions,
): Promise<void> {
  if (!options.enabled) return;

  const cachePath = options.cachePath ?? getDefaultAuthCachePath();
  const cache = await loadCache(cachePath);
  const key = getCacheKey(baseUrl, username);

  delete cache[key];
  await saveCache(cachePath, cache);
}
