import { ChecksumData, FileInfo } from '../types.js';

function toKeyValuePairs(fields: Array<[string, string | undefined]>): string {
  return fields
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`)
    .join('\t');
}

export function formatDryRecord(options: {
  file: FileInfo;
  checksums: ChecksumData;
  cached: boolean;
  exists?: boolean;
  romName?: string;
}): string {
  const { file, checksums, cached, exists, romName } = options;
  const status = exists === true ? 'existing' : exists === false ? 'new' : 'unknown';

  const kv = toKeyValuePairs([
    ['source', cached ? 'cache' : 'computed'],
    ['crc32', checksums.crc32],
    ['md5', checksums.md5],
    ['sha1', checksums.sha1],
    ['rom', romName],
  ]);

  return `${status}\t${file.absolutePath}\t${kv}`;
}

export function formatUploadRecord(options: {
  status: 'uploaded' | 'skipped' | 'failed';
  file: FileInfo;
  reason?: string;
  romName?: string;
  error?: string;
}): string {
  const { status, file, reason, romName, error } = options;
  const kv = toKeyValuePairs([
    ['reason', reason],
    ['rom', romName],
    ['error', error],
  ]);

  if (!kv) {
    return `${status}\t${file.absolutePath}`;
  }

  return `${status}\t${file.absolutePath}\t${kv}`;
}
