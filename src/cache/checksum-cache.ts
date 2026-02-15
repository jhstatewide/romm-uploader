/**
 * Checksum cache module
 * Local disk cache for checksum reuse across runs
 */

import { ChecksumCacheEntry, ChecksumData } from '../types.js';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { dirname } from 'path';

export interface ChecksumCacheOptions {
  enabled: boolean;
  maxMb: number;
  cachePath?: string;
}

interface CacheData {
  entries: Map<string, ChecksumCacheEntry>;
  totalSize: number;
}

// In-memory cache
const cache: CacheData = {
  entries: new Map(),
  totalSize: 0,
};

let cacheLoaded = false;

/**
 * Get default cache path based on XDG spec
 */
function getDefaultCachePath(): string {
  const xdgCacheHome = process.env.XDG_CACHE_HOME;
  if (xdgCacheHome) {
    return `${xdgCacheHome}/romm-uploader/checksum-cache.json`;
  }
  return `${process.env.HOME ?? '~'}/.cache/romm-uploader/checksum-cache.json`;
}

/**
 * Load cache from disk
 */
async function loadCache(cachePath: string): Promise<void> {
  if (cacheLoaded) return;

  try {
    if (!existsSync(cachePath)) {
      cacheLoaded = true;
      return;
    }

    const data = await readFile(cachePath, 'utf-8');
    const parsed = JSON.parse(data);

    if (parsed.entries) {
      for (const [key, entry] of Object.entries(parsed.entries)) {
        cache.entries.set(key, entry as ChecksumCacheEntry);
      }
    }

    cacheLoaded = true;
  } catch {
    // If cache is corrupt, start fresh
    cache.entries.clear();
    cacheLoaded = true;
  }
}

/**
 * Save cache to disk
 */
async function saveCache(cachePath: string): Promise<void> {
  try {
    const dir = dirname(cachePath);
    if (!existsSync(dir)) {
      await mkdir(dir, { recursive: true });
    }

    const data = {
      entries: Object.fromEntries(cache.entries),
      version: 1,
    };

    await writeFile(cachePath, JSON.stringify(data, null, 2));
  } catch (error) {
    console.warn(`⚠️  Warning: Failed to save checksum cache: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Calculate approximate size of cache entry in bytes
 */
function calculateEntrySize(entry: ChecksumCacheEntry): number {
  return (
    entry.path.length +
    8 + // size (number)
    8 + // mtime (number)
    (entry.checksums.crc32?.length ?? 0) +
    (entry.checksums.md5?.length ?? 0) +
    (entry.checksums.sha1?.length ?? 0) +
    100 // overhead
  );
}

/**
 * Evict oldest entries to stay under max size (LRU)
 */
function evictOldEntries(maxBytes: number): void {
  const entriesArray = Array.from(cache.entries.entries());
  let currentSize = entriesArray.reduce((sum, [, entry]) => sum + calculateEntrySize(entry), 0);

  // Sort by mtime (oldest first)
  entriesArray.sort((a, b) => a[1].mtime - b[1].mtime);

  for (const [key, entry] of entriesArray) {
    if (currentSize <= maxBytes) break;

    const entrySize = calculateEntrySize(entry);
    cache.entries.delete(key);
    currentSize -= entrySize;
  }
}

/**
 * Get cached checksum for a file if valid
 * Validation: absolute path + file size + modification time
 */
export async function getCachedChecksum(
  filePath: string,
  size: number,
  mtime: number,
  options: ChecksumCacheOptions,
): Promise<ChecksumData | null> {
  if (!options.enabled) return null;

  const cachePath = options.cachePath ?? getDefaultCachePath();
  await loadCache(cachePath);

  const entry = cache.entries.get(filePath);

  if (!entry) return null;

  // Validate cache entry
  if (entry.size !== size || entry.mtime !== mtime) {
    // Cache invalid - file changed
    cache.entries.delete(filePath);
    return null;
  }

  return entry.checksums;
}

/**
 * Store checksum in cache
 */
export async function setCachedChecksum(
  entry: ChecksumCacheEntry,
  options: ChecksumCacheOptions,
): Promise<void> {
  if (!options.enabled) return;

  const cachePath = options.cachePath ?? getDefaultCachePath();
  await loadCache(cachePath);

  // Add new entry
  cache.entries.set(entry.path, entry);

  // Evict old entries if over size limit
  const maxBytes = options.maxMb * 1024 * 1024;
  evictOldEntries(maxBytes);

  // Save to disk
  await saveCache(cachePath);
}
