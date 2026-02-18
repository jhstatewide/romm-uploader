export async function readUploadFile(filePath: string): Promise<Uint8Array> {
  const { readFile } = await import('fs/promises');
  return readFile(filePath);
}

export async function computeUploadChecksums(filePath: string): Promise<{
  crc32: string;
  md5: string;
  sha1: string;
}> {
  const { computeChecksums } = await import('../checksum/compute-checksum.js');
  const checksums = await computeChecksums(filePath, ['crc32', 'md5', 'sha1']);
  return {
    crc32: checksums.crc32,
    md5: checksums.md5,
    sha1: checksums.sha1,
  };
}

export function createUploadFormData(
  fileData: Uint8Array,
  filename: string,
  platformId: number,
): FormData {
  const body = new FormData();
  body.append(filename, new Blob([fileData], { type: 'application/octet-stream' }), filename);
  body.append('x-upload-platform', String(platformId));
  return body;
}

export function createUploadHeaders(
  accessToken: string,
  platformId: number,
  filename: string,
  csrfToken?: string | null,
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'X-Upload-Platform': String(platformId),
    'X-Upload-Filename': filename,
  };

  if (csrfToken) {
    headers['X-CSRFToken'] = csrfToken;
  }

  return headers;
}
