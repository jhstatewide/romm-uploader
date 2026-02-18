import { RommClient } from '../romm/client.js';
import { ChecksumData, CliOptions, FileInfo } from '../types.js';
import { resolveChecksumsForFile } from './resolve-checksums.js';

export interface DryRunFileResult {
  file: FileInfo;
  checksums: ChecksumData;
  cached: boolean;
  exists?: boolean;
  romName?: string;
}

export interface DryRunFileError {
  file: FileInfo;
  error: string;
}

/**
 * Process a single file for dry-run mode.
 */
export async function processDryFile(options: {
  config: CliOptions;
  file: FileInfo;
  client?: RommClient;
  onDebug?: (message: string) => void;
}): Promise<{ result?: DryRunFileResult; error?: DryRunFileError }> {
  const { config, file, client, onDebug } = options;

  let checksums: ChecksumData;
  let fromCache: boolean;

  try {
    const resolved = await resolveChecksumsForFile(config, file);
    checksums = resolved.checksums;
    fromCache = resolved.cached;
    onDebug?.(`${fromCache ? 'cached' : 'computed'} ${file.absolutePath}`);
  } catch (error) {
    return {
      error: {
        file,
        error: error instanceof Error ? error.message : 'unknown error',
      },
    };
  }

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
      // Ignore lookup errors for dry mode
    }
  }

  return {
    result: {
      file,
      checksums,
      cached: fromCache,
      exists,
      romName,
    },
  };
}
