import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { discoverFiles } from '../../src/files/discover-files.js';
import { mkdir, writeFile, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

describe('discoverFiles', () => {
  let testDir: string;

  beforeEach(async () => {
    // Create temp test directory
    testDir = join(tmpdir(), `romm-test-${Date.now()}`);
    await mkdir(testDir);
  });

  afterEach(async () => {
    // Cleanup
    try {
      await rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  it('should discover files from explicit file paths', async () => {
    const filePath = join(testDir, 'test.rom');
    await writeFile(filePath, 'test content');

    const files = await discoverFiles({
      paths: [filePath],
      uploadFiles: [],
      uploadDirs: [],
      globs: [],
      recursive: false,
    });

    expect(files).toHaveLength(1);
    expect(files[0].absolutePath).toBe(filePath);
    expect(files[0].size).toBe(12); // 'test content'.length
  });

  it('should discover files from directories', async () => {
    const file1 = join(testDir, 'game1.smc');
    const file2 = join(testDir, 'game2.smc');
    await writeFile(file1, 'content1');
    await writeFile(file2, 'content2');

    const files = await discoverFiles({
      paths: [testDir],
      uploadFiles: [],
      uploadDirs: [],
      globs: [],
      recursive: false,
    });

    expect(files).toHaveLength(2);
    expect(files.map((f) => f.absolutePath)).toContain(file1);
    expect(files.map((f) => f.absolutePath)).toContain(file2);
  });

  it('should discover files from glob patterns', async () => {
    const file1 = join(testDir, 'game1.smc');
    const file2 = join(testDir, 'game2.smc');
    await writeFile(file1, 'content1');
    await writeFile(file2, 'content2');

    const files = await discoverFiles({
      paths: [],
      uploadFiles: [],
      uploadDirs: [],
      globs: [`${testDir}/*.smc`],
      recursive: false,
    });

    expect(files).toHaveLength(2);
  });

  it('should deduplicate files', async () => {
    const filePath = join(testDir, 'test.rom');
    await writeFile(filePath, 'test content');

    // Same file specified multiple times
    const files = await discoverFiles({
      paths: [filePath, filePath],
      uploadFiles: [],
      uploadDirs: [],
      globs: [],
      recursive: false,
    });

    expect(files).toHaveLength(1);
  });
});
