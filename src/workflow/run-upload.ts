import { printPlannedActions } from '../output/planner.js';
import { CliOptions } from '../types.js';
import { createClient } from './create-client.js';
import { discoverInputFiles } from './discover-input.js';
import { isHuman, isVerbose, writeStderr, writeStdout } from './io.js';
import { processUploadFile } from './process-upload-file.js';
import { formatUploadRecord } from '../output/records.js';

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

  const files = await discoverInputFiles(config);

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

    const processed = await processUploadFile({
      config,
      file,
      client,
      platformId,
      uploadedChecksums,
      onDebug: isVerbose(config)
        ? (message: string): void => writeStderr(`debug: ${message}`)
        : undefined,
    });

    if (isHuman(config)) {
      if (processed.status === 'uploaded') {
        writeStdout(
          formatUploadRecord({
            status: 'uploaded',
            file: processed.file,
          }),
        );
      } else if (processed.status === 'skipped_exists') {
        if (processed.skippedReason === 'already_exists') {
          writeStdout(
            formatUploadRecord({
              status: 'skipped',
              file: processed.file,
              reason: 'already_exists',
              romName: processed.romName ?? 'unknown',
            }),
          );
        } else {
          writeStdout(
            formatUploadRecord({
              status: 'skipped',
              file: processed.file,
              reason: 'duplicate_in_run',
            }),
          );
        }
      } else {
        writeStdout(
          formatUploadRecord({
            status: 'failed',
            file: processed.file,
            error: processed.error,
          }),
        );
      }
    }

    results.push({
      file: processed.file,
      status: processed.status,
      error: processed.error,
      romName: processed.romName,
    });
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
