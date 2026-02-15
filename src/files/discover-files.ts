/**
 * File discovery module
 * Resolves files from args (file, dir, glob), filters unsupported entries
 */

import { FileInfo } from '../types.js';

/**
 * Discover files from all input sources
 * Per PLAN: positional paths, --upload-file, --upload-dir, --glob
 * Returns merged, deduplicated, sorted list
 */
export async function discoverFiles(options: {
  paths: string[];
  uploadFiles: string[];
  uploadDirs: string[];
  globs: string[];
  recursive: boolean;
}): Promise<FileInfo[]> {
  // TODO: Phase 2 implementation
  console.log('[discover-files] Discovering files...', options);
  return [];
}
