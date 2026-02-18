import { FileInfo } from '../types.js';
import { DiscoverOptions } from './discover-types.js';
import {
  discoverFromGlobs,
  discoverFromPaths,
  discoverFromUploadDirs,
  discoverFromUploadFiles,
} from './discover-sources.js';

function deduplicateFiles(files: FileInfo[]): FileInfo[] {
  const seen = new Set<string>();
  const unique: FileInfo[] = [];

  for (const file of files) {
    if (seen.has(file.absolutePath)) continue;
    seen.add(file.absolutePath);
    unique.push(file);
  }

  return unique;
}

/**
 * Discover files from all input sources
 * Per PLAN: positional paths, --upload-file, --upload-dir, --glob
 * Returns merged, deduplicated list
 */
export async function discoverFiles(options: DiscoverOptions): Promise<FileInfo[]> {
  const allFiles: FileInfo[] = [];

  if (options.paths.length > 0) {
    allFiles.push(...(await discoverFromPaths(options.paths, options.recursive)));
  }

  if (options.uploadFiles.length > 0) {
    allFiles.push(...(await discoverFromUploadFiles(options.uploadFiles)));
  }

  if (options.uploadDirs.length > 0) {
    allFiles.push(...(await discoverFromUploadDirs(options.uploadDirs, options.recursive)));
  }

  if (options.globs.length > 0) {
    allFiles.push(...(await discoverFromGlobs(options.globs)));
  }

  return deduplicateFiles(allFiles);
}
