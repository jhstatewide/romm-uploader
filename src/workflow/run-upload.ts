import { getCachedChecksum, setCachedChecksum } from '../cache/checksum-cache.js';
import { computeChecksums } from '../checksum/compute-checksum.js';
import { discoverFiles } from '../files/discover-files.js';
import { printPlannedActions } from '../output/planner.js';
import { CliOptions } from '../types.js';
import { createClient } from './create-client.js';
import { isHuman, isVerbose, writeStderr, writeStdout } from './io.js';

/**
 * Run upload mode and print results.
 */
export async function runUploadMode(config: CliOptions): Promise<number> {
  if (isVerbose(config)) {
    writeStderr('info: upload start');
    printPlannedActions(config);
  }

  const client = await createClient(config);

  try {
    await client.authenticate();
    if (isVerbose(config)) {
      writeStderr(`info: connected ${config.baseUrl}`);
    }
  } catch (error) {
    console.error('error: failed to connect:', error instanceof Error ? error.message : error);
    return 1;
  }

  let platformId: number;
  try {
    platformId = await client.resolvePlatform(config.platform!);
    if (isVerbose(config)) {
      writeStderr(`info: platform ${config.platform} (id=${platformId})`);
    }
  } catch (error) {
    console.error(
      'error: failed to resolve platform:',
      error instanceof Error ? error.message : error,
    );
    return 2;
  }

  if (isVerbose(config)) {
    writeStderr('info: discovering files');
  }

  const files = await discoverFiles({
    paths: config.paths,
    uploadFiles: config.uploadFiles,
    uploadDirs: config.uploadDirs,
    globs: config.globs,
    recursive: config.recursive,
  });

  if (files.length === 0) {
    if (isHuman(config)) {
      writeStderr('info: no files found');
    }
    return 0;
  }

  if (isVerbose(config)) {
    writeStderr(`info: found ${files.length} file(s)`);
  }

  const results: Array<{
    file: (typeof files)[0];
    status: 'skipped_exists' | 'uploaded' | 'failed';
    error?: string;
    romName?: string;
  }> = [];

  const uploadedChecksums = new Set<string>();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const progress = `[${i + 1}/${files.length}]`;

    if (isVerbose(config)) {
      writeStderr(`${progress} ${file.absolutePath}`);
    }

    try {
      let checksums = await getCachedChecksum(file.absolutePath, file.size, file.mtime, {
        enabled: config.cacheEnabled,
        maxMb: config.cacheMaxMb,
        cachePath: config.cachePath,
      });

      if (!checksums) {
        if (isVerbose(config)) {
          writeStderr('debug: computing checksums');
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

      const checksumKey = checksums.sha1;
      if (uploadedChecksums.has(checksumKey)) {
        if (isHuman(config)) {
          writeStdout(`skipped\t${file.absolutePath}\treason=duplicate_in_run`);
        }
        results.push({ file, status: 'skipped_exists' });
        continue;
      }

      if (isVerbose(config)) {
        writeStderr('debug: checking existence in romm');
      }

      const lookup = await client.lookupRomByHash({
        crc32: checksums.crc32,
        md5: checksums.md5,
        sha1: checksums.sha1,
      });

      if (lookup.exists) {
        if (isHuman(config)) {
          const romName = lookup.rom?.name ?? 'unknown';
          writeStdout(`skipped\t${file.absolutePath}\treason=already_exists\trom=${romName}`);
        }
        results.push({ file, status: 'skipped_exists', romName: lookup.rom?.name });
        uploadedChecksums.add(checksumKey);
        continue;
      }

      if (isVerbose(config)) {
        writeStderr('debug: uploading');
      }

      const filename = file.absolutePath.split('/').pop()!;
      await client.uploadRom({
        filePath: file.absolutePath,
        platformId,
        filename,
      });

      if (isHuman(config)) {
        writeStdout(`uploaded\t${file.absolutePath}`);
      }
      results.push({ file, status: 'uploaded' });
      uploadedChecksums.add(checksumKey);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      if (isHuman(config)) {
        writeStdout(`failed\t${file.absolutePath}\terror=${errorMsg}`);
      }
      results.push({ file, status: 'failed', error: errorMsg });
    }
  }

  const uploaded = results.filter((r) => r.status === 'uploaded').length;
  const skipped = results.filter((r) => r.status === 'skipped_exists').length;
  const failed = results.filter((r) => r.status === 'failed').length;

  if (config.json) {
    writeStdout(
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
  } else {
    writeStderr(
      `info: summary total=${results.length} uploaded=${uploaded} skipped=${skipped} failed=${failed}`,
    );
  }

  return failed > 0 ? 1 : 0;
}
