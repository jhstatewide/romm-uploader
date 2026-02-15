/**
 * Checksum cache module
 * Local disk cache for checksum reuse across runs
 */

import { ChecksumCacheEntry } from '../types.js';

export interface ChecksumCacheOptions {
  enabled: boolean;
  maxMb: number;
  cachePath?: string;
}

/**
 * Get cached checksum for a file if valid
 * Validation: absolute path + file size + modification time
 */
export async function getCachedChecksum(
  _filePath: string,
  _size: number,
  _mtime: number,
  _options: ChecksumCacheOptions,
): Promise<ChecksumCacheEntry | null> {
  // TODO: Phase 2 implementation
  return null;
}

/**
 * Store checksum in cache
 */
export async function setCachedChecksum(
  entry: ChecksumCacheEntry,
  _options: ChecksumCacheOptions,
): Promise<void> {
  // TODO: Phase 2 implementation
  console.log(`[checksum-cache] Caching checksum for ${entry.path}`);
}
