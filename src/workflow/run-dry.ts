import { CliOptions } from '../types.js';
import { createClient } from './create-client.js';
import { discoverInputFiles } from './discover-input.js';
import { isHuman, isVerbose, writeStderr, writeStdout } from './io.js';
import { DryRunFileResult, processDryFile } from './process-dry-file.js';
import { formatDryRecord } from '../output/records.js';

/**
 * Run dry mode and print results.
 */
export async function runDryMode(config: CliOptions): Promise<number> {
  if (isVerbose(config)) {
    writeStderr('info: dry-run start');
  }

  const files = await discoverInputFiles(config);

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

  const results: DryRunFileResult[] = [];

  for (const file of files) {
    const processed = await processDryFile({
      config,
      file,
      client,
      onDebug: isVerbose(config)
        ? (message: string): void => writeStderr(`debug: ${message}`)
        : undefined,
    });

    if (processed.error) {
      if (isHuman(config)) {
        writeStderr(`error: checksum failed ${file.absolutePath}: ${processed.error.error}`);
      }
      continue;
    }

    if (processed.result) {
      results.push(processed.result);
    }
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
    writeStdout(formatDryRecord({ file, checksums, cached, exists, romName }));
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
