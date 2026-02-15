/**
 * File discovery module
 * Resolves files from args (file, dir, glob), filters unsupported entries
 */

import { FileInfo } from '../types.js';
import { promises as fs } from 'fs';
import { resolve } from 'path';
import fg from 'fast-glob';

/**
 * Get file info for a path
 */
async function getFileInfo(filePath: string): Promise<FileInfo | null> {
  try {
    const absolutePath = resolve(filePath);
    const stats = await fs.stat(absolutePath);
    
    if (!stats.isFile()) {
      return null;
    }

    return {
      absolutePath,
      size: stats.size,
      mtime: stats.mtime.getTime(),
    };
  } catch {
    return null;
  }
}

/**
 * Discover files from positional paths (files or directories)
 */
async function discoverFromPaths(
  paths: string[],
  recursive: boolean,
): Promise<FileInfo[]> {
  const files: FileInfo[] = [];

  for (const path of paths) {
    const absolutePath = resolve(path);
    
    try {
      const stats = await fs.stat(absolutePath);

      if (stats.isFile()) {
        const info = await getFileInfo(absolutePath);
        if (info) files.push(info);
      } else if (stats.isDirectory()) {
        const pattern = recursive ? '**/*' : '*';
        const dirFiles = await fg(pattern, {
          cwd: absolutePath,
          absolute: true,
          onlyFiles: true,
          dot: false,
        });

        for (const filePath of dirFiles) {
          const info = await getFileInfo(filePath);
          if (info) files.push(info);
        }
      }
    } catch (error) {
      console.warn(`⚠️  Warning: Cannot access ${path}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  return files;
}

/**
 * Discover files from explicit --upload-file options
 */
async function discoverFromFiles(filePaths: string[]): Promise<FileInfo[]> {
  const files: FileInfo[] = [];

  for (const filePath of filePaths) {
    const info = await getFileInfo(filePath);
    if (info) {
      files.push(info);
    } else {
      console.warn(`⚠️  Warning: Cannot read file ${filePath}`);
    }
  }

  return files;
}

/**
 * Discover files from --upload-dir options
 */
async function discoverFromDirs(
  dirPaths: string[],
  recursive: boolean,
): Promise<FileInfo[]> {
  const files: FileInfo[] = [];

  for (const dirPath of dirPaths) {
    try {
      const absoluteDir = resolve(dirPath);
      const stats = await fs.stat(absoluteDir);

      if (!stats.isDirectory()) {
        console.warn(`⚠️  Warning: ${dirPath} is not a directory`);
        continue;
      }

      const pattern = recursive ? '**/*' : '*';
      const dirFiles = await fg(pattern, {
        cwd: absoluteDir,
        absolute: true,
        onlyFiles: true,
        dot: false,
      });

      // Sort files for consistent ordering
      dirFiles.sort();

      for (const filePath of dirFiles) {
        const info = await getFileInfo(filePath);
        if (info) files.push(info);
      }
    } catch (error) {
      console.warn(`⚠️  Warning: Cannot access directory ${dirPath}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  return files;
}

/**
 * Discover files from --glob options
 */
async function discoverFromGlobs(patterns: string[]): Promise<FileInfo[]> {
  const files: FileInfo[] = [];

  const globFiles = await fg(patterns, {
    absolute: true,
    onlyFiles: true,
    dot: false,
  });

  // Sort for consistent ordering
  globFiles.sort();

  for (const filePath of globFiles) {
    const info = await getFileInfo(filePath);
    if (info) files.push(info);
  }

  return files;
}

/**
 * Deduplicate files by absolute path, keeping first occurrence
 */
function deduplicateFiles(files: FileInfo[]): FileInfo[] {
  const seen = new Set<string>();
  const unique: FileInfo[] = [];

  for (const file of files) {
    if (!seen.has(file.absolutePath)) {
      seen.add(file.absolutePath);
      unique.push(file);
    }
  }

  return unique;
}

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
  const allFiles: FileInfo[] = [];

  // Process in order: positional paths, --upload-file, --upload-dir, --glob
  if (options.paths.length > 0) {
    const files = await discoverFromPaths(options.paths, options.recursive);
    allFiles.push(...files);
  }

  if (options.uploadFiles.length > 0) {
    const files = await discoverFromFiles(options.uploadFiles);
    allFiles.push(...files);
  }

  if (options.uploadDirs.length > 0) {
    const files = await discoverFromDirs(options.uploadDirs, options.recursive);
    allFiles.push(...files);
  }

  if (options.globs.length > 0) {
    const files = await discoverFromGlobs(options.globs);
    allFiles.push(...files);
  }

  // Deduplicate by absolute path
  const uniqueFiles = deduplicateFiles(allFiles);

  return uniqueFiles;
}
