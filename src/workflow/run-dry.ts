import { getCachedChecksum, setCachedChecksum } from '../cache/checksum-cache.js';
import { computeChecksums } from '../checksum/compute-checksum.js';
import { discoverFiles } from '../files/discover-files.js';
import { ChecksumData, CliOptions, FileInfo } from '../types.js';
import { createClient } from './create-client.js';
import { isHuman, isVerbose, writeStderr, writeStdout } from './io.js';

function statusLabel(exists: boolean | undefined): string {
  if (exists === true) return 'existing';
  if (exists === false) return 'new';
  return 'unknown';
}

/**
 * Run dry mode and print results.
 */
export async function runDryMode(config: CliOptions): Promise<number> {
  if (isVerbose(config)) {
    writeStderr('info: dry-run start');
  }

  const files = await discoverFiles({
    paths: config.paths,
    uploadFiles: config.uploadFiles,
    uploadDirs: config.uploadDirs,
    globs: config.globs,
    recursive: config.recursive,
  });

  if (files.length === 0) {
    if (config.json) {
      writeStdout(JSON.stringify({ files: [], summary: { total: 0 } }, null, 2));
    } else {
      writeStderr('info: no files found');
    }
    return 0;
  }

  if (isVerbose(config)) {
    writeStderr(`info: discovered ${files.length} file(s)`);
  }

  const checkExistence = config.baseUrl && config.username && config.password;
  let client = undefined;

  if (checkExistence) {
    client = await createClient(config);
    try {
      await client.authenticate();
      if (isVerbose(config)) {
        writeStderr(`info: connected ${config.baseUrl}`);
      }
    } catch (error) {
      if (isHuman(config)) {
        writeStderr(
          `warning: cannot connect to romm: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        writeStderr('warning: existence checks skipped');
      }
    }
  }

  const results: Array<{
    file: FileInfo;
    checksums: ChecksumData;
    cached: boolean;
    exists?: boolean;
    romName?: string;
  }> = [];

  for (const file of files) {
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
      if (isVerbose(config)) {
        writeStderr(`debug: cached ${file.absolutePath}`);
      }
    } else {
      try {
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

        if (isVerbose(config)) {
          writeStderr(`debug: computed ${file.absolutePath}`);
        }
      } catch (error) {
        if (isHuman(config)) {
          writeStderr(
            `error: checksum failed ${file.absolutePath}: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        }
        continue;
      }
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

    results.push({ file, checksums, cached: fromCache, exists, romName });
  }

  if (config.json) {
    writeStdout(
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
    return 0;
  }

  for (const { file, checksums, cached, exists, romName } of results) {
    const romField = romName ? `\trom=${romName}` : '';
    writeStdout(
      `${statusLabel(exists)}\t${file.absolutePath}\tsource=${cached ? 'cache' : 'computed'}\tcrc32=${checksums.crc32}\tmd5=${checksums.md5}\tsha1=${checksums.sha1}${romField}`,
    );
  }

  const cached = results.filter((r) => r.cached).length;
  const computed = results.filter((r) => !r.cached).length;
  const existing = results.filter((r) => r.exists).length;
  const newFiles = results.filter((r) => r.exists === false).length;

  writeStderr(`info: summary total=${results.length} cache=${cached} computed=${computed}`);
  if (checkExistence) {
    writeStderr(`info: existence existing=${existing} new=${newFiles}`);
  }

  return 0;
}
