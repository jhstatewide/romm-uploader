import { getCachedChecksum, setCachedChecksum } from '../cache/checksum-cache.js';
import { computeChecksums } from '../checksum/compute-checksum.js';
import { ChecksumData, CliOptions, FileInfo } from '../types.js';

export interface ResolvedChecksums {
  checksums: ChecksumData;
  cached: boolean;
}

/**
 * Get checksums from cache when possible, otherwise compute and persist.
 */
export async function resolveChecksumsForFile(
  config: CliOptions,
  file: FileInfo,
): Promise<ResolvedChecksums> {
  const cachedChecksums = await getCachedChecksum(file.absolutePath, file.size, file.mtime, {
    enabled: config.cacheEnabled,
    maxMb: config.cacheMaxMb,
    cachePath: config.cachePath,
  });

  if (cachedChecksums) {
    return { checksums: cachedChecksums, cached: true };
  }

  const checksums = await computeChecksums(file.absolutePath, []);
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

  return { checksums, cached: false };
}
