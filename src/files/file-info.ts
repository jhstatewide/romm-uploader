import { promises as fs } from 'fs';
import { resolve } from 'path';
import fg from 'fast-glob';
import { FileInfo } from '../types.js';

export function warn(message: string): void {
  console.warn(`⚠️  Warning: ${message}`);
}

export async function toFileInfo(filePath: string): Promise<FileInfo | null> {
  try {
    const absolutePath = resolve(filePath);
    const stats = await fs.stat(absolutePath);
    if (!stats.isFile()) return null;

    return {
      absolutePath,
      size: stats.size,
      mtime: stats.mtime.getTime(),
    };
  } catch {
    return null;
  }
}

export async function collectFileInfos(paths: string[]): Promise<FileInfo[]> {
  const results: FileInfo[] = [];
  for (const filePath of paths) {
    const info = await toFileInfo(filePath);
    if (info) {
      results.push(info);
    }
  }
  return results;
}

export async function listDirectoryFiles(directory: string, recursive: boolean): Promise<string[]> {
  const pattern = recursive ? '**/*' : '*';
  const files = await fg(pattern, {
    cwd: directory,
    absolute: true,
    onlyFiles: true,
    dot: false,
  });
  files.sort();
  return files;
}
