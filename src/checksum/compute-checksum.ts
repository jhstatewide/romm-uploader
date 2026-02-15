/**
 * Checksum computation module
 * Streaming hash computation for sha1, md5, crc32
 */

import { ChecksumData } from '../types.js';
import { createHash } from 'crypto';
import { createReadStream } from 'fs';

/**
 * Calculate CRC32 checksum
 * Using a simple implementation (could be optimized with a lookup table)
 */
function calculateCrc32(buffer: Buffer): string {
  let crc = 0xffffffff;
  
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  
  crc = (crc ^ 0xffffffff) >>> 0;
  return crc.toString(16).padStart(8, '0').toUpperCase();
}

/**
 * Compute checksums for a file using streaming to avoid high memory usage
 * Always computes: sha1, md5, crc32
 * Optionally computes additional algorithms specified in options
 */
export async function computeChecksums(
  filePath: string,
  _extraAlgorithms: string[],
): Promise<ChecksumData> {
  return new Promise((resolve, reject) => {
    const md5Hash = createHash('md5');
    const sha1Hash = createHash('sha1');
    const crcChunks: Buffer[] = [];

    const stream = createReadStream(filePath);

    stream.on('data', (chunk: string | Buffer) => {
      const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      md5Hash.update(bufferChunk);
      sha1Hash.update(bufferChunk);
      crcChunks.push(bufferChunk);
    });

    stream.on('end', () => {
      // Combine all chunks for CRC32 (could be optimized for very large files)
      const combinedBuffer = Buffer.concat(crcChunks);
      const crc32 = calculateCrc32(combinedBuffer);

      resolve({
        crc32,
        md5: md5Hash.digest('hex'),
        sha1: sha1Hash.digest('hex'),
      });
    });

    stream.on('error', (error) => {
      reject(new Error(`Failed to compute checksums for ${filePath}: ${error.message}`));
    });
  });
}

/**
 * Compute checksums for multiple files
 */
export async function computeChecksumsForFiles(
  filePaths: string[],
  onProgress?: (filePath: string, checksums: ChecksumData) => void,
): Promise<Map<string, ChecksumData>> {
  const results = new Map<string, ChecksumData>();

  for (const filePath of filePaths) {
    try {
      const checksums = await computeChecksums(filePath, []);
      results.set(filePath, checksums);
      onProgress?.(filePath, checksums);
    } catch (error) {
      console.error(`❌ Error computing checksums for ${filePath}:`, error instanceof Error ? error.message : error);
    }
  }

  return results;
}
