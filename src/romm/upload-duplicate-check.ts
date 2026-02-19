export interface ExistingRomFile {
  fileName: string;
  crcHash?: string;
  md5Hash?: string;
  sha1Hash?: string;
}

export interface UploadChecksums {
  crc32: string;
  md5: string;
  sha1: string;
}

const DUPLICATE_PREFIX = '❌ File with the same checksum already exists in RomM';

export function buildDuplicateError(duplicateNames: string): Error {
  return new Error(`${DUPLICATE_PREFIX}: ${duplicateNames}`);
}

export function isDuplicateError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith(DUPLICATE_PREFIX);
}

export function findDuplicateMatches(
  existingFiles: ExistingRomFile[],
  checksums: UploadChecksums,
): ExistingRomFile[] {
  return existingFiles.filter(
    (file) =>
      file.crcHash === checksums.crc32 ||
      file.md5Hash === checksums.md5 ||
      file.sha1Hash === checksums.sha1,
  );
}

export function shouldWarnDuplicateLookupFailure(error: unknown): boolean {
  return !(error instanceof Error && error.message.includes('404'));
}
