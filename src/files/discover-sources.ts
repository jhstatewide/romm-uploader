import { promises as fs } from 'fs';
import { resolve } from 'path';
import fg from 'fast-glob';
import { FileInfo } from '../types.js';
import { collectFileInfos, listDirectoryFiles, toFileInfo, warn } from './file-info.js';

export async function discoverFromPaths(paths: string[], recursive: boolean): Promise<FileInfo[]> {
  const files: FileInfo[] = [];

  for (const inputPath of paths) {
    const absolutePath = resolve(inputPath);

    try {
      const stats = await fs.stat(absolutePath);

      if (stats.isFile()) {
        const info = await toFileInfo(absolutePath);
        if (info) files.push(info);
        continue;
      }

      if (stats.isDirectory()) {
        const discovered = await listDirectoryFiles(absolutePath, recursive);
        files.push(...(await collectFileInfos(discovered)));
      }
    } catch (error) {
      warn(
        `Cannot access ${inputPath}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  return files;
}

export async function discoverFromUploadFiles(filePaths: string[]): Promise<FileInfo[]> {
  const files: FileInfo[] = [];
  for (const filePath of filePaths) {
    const info = await toFileInfo(filePath);
    if (info) {
      files.push(info);
    } else {
      warn(`Cannot read file ${filePath}`);
    }
  }
  return files;
}

export async function discoverFromUploadDirs(
  dirPaths: string[],
  recursive: boolean,
): Promise<FileInfo[]> {
  const files: FileInfo[] = [];

  for (const dirPath of dirPaths) {
    try {
      const absoluteDir = resolve(dirPath);
      const stats = await fs.stat(absoluteDir);

      if (!stats.isDirectory()) {
        warn(`${dirPath} is not a directory`);
        continue;
      }

      const discovered = await listDirectoryFiles(absoluteDir, recursive);
      files.push(...(await collectFileInfos(discovered)));
    } catch (error) {
      warn(
        `Cannot access directory ${dirPath}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  return files;
}

export async function discoverFromGlobs(patterns: string[]): Promise<FileInfo[]> {
  const globFiles = await fg(patterns, {
    absolute: true,
    onlyFiles: true,
    dot: false,
  });
  globFiles.sort();
  return collectFileInfos(globFiles);
}
