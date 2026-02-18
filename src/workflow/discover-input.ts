import { discoverFiles } from '../files/discover-files.js';
import { CliOptions, FileInfo } from '../types.js';

/**
 * Resolve all input files from CLI options.
 */
export async function discoverInputFiles(config: CliOptions): Promise<FileInfo[]> {
  return discoverFiles({
    paths: config.paths,
    uploadFiles: config.uploadFiles,
    uploadDirs: config.uploadDirs,
    globs: config.globs,
    recursive: config.recursive,
  });
}
