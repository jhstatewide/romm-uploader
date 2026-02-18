import { RommClient } from '../romm/client.js';
import { CliOptions, FileInfo } from '../types.js';
import { resolveChecksumsForFile } from './resolve-checksums.js';

export type UploadFileStatus = 'skipped_exists' | 'uploaded' | 'failed';

export interface UploadFileProcessResult {
  file: FileInfo;
  status: UploadFileStatus;
  error?: string;
  romName?: string;
  skippedReason?: 'duplicate_in_run' | 'already_exists';
}

/**
 * Process a single file for upload mode.
 */
export async function processUploadFile(options: {
  config: CliOptions;
  file: FileInfo;
  client: RommClient;
  platformId: number;
  uploadedChecksums: Set<string>;
  onDebug?: (message: string) => void;
}): Promise<UploadFileProcessResult> {
  const { config, file, client, platformId, uploadedChecksums, onDebug } = options;

  try {
    const resolved = await resolveChecksumsForFile(config, file);
    const checksums = resolved.checksums;
    onDebug?.(`${resolved.cached ? 'cached' : 'computed'} checksums`);

    const checksumKey = checksums.sha1;
    if (uploadedChecksums.has(checksumKey)) {
      return {
        file,
        status: 'skipped_exists',
        skippedReason: 'duplicate_in_run',
      };
    }

    onDebug?.('checking existence in romm');
    const lookup = await client.lookupRomByHash({
      crc32: checksums.crc32,
      md5: checksums.md5,
      sha1: checksums.sha1,
    });

    if (lookup.exists) {
      uploadedChecksums.add(checksumKey);
      return {
        file,
        status: 'skipped_exists',
        romName: lookup.rom?.name,
        skippedReason: 'already_exists',
      };
    }

    onDebug?.('uploading');
    const filename = file.absolutePath.split('/').pop()!;
    await client.uploadRom({
      filePath: file.absolutePath,
      platformId,
      filename,
    });

    uploadedChecksums.add(checksumKey);
    return {
      file,
      status: 'uploaded',
    };
  } catch (error) {
    return {
      file,
      status: 'failed',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
