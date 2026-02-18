import { Platform, RomLookupResult } from '../types.js';
import { RommFilesResponse, RommPlatformResponse, RommRomResponse } from './client-types.js';

export function mapPlatform(response: RommPlatformResponse): Platform {
  return {
    id: response.id,
    slug: response.slug,
    fsSlug: response.fs_slug,
    name: response.name,
    customName: response.custom_name,
  };
}

export function mapPlatforms(responses: RommPlatformResponse[]): Platform[] {
  return responses.map(mapPlatform);
}

export function mapLookupResult(response: RommRomResponse): RomLookupResult {
  return {
    exists: true,
    rom: {
      id: response.id,
      name: response.name,
      platformId: response.platform_id,
      platformSlug: response.platform_slug,
      fileName: response.file_name,
      fileSize: response.file_size,
      crcHash: response.crc_hash,
      md5Hash: response.md5_hash,
      sha1Hash: response.sha1_hash,
      raHash: response.ra_hash,
    },
  };
}

export function mapFilesByFilename(response: RommFilesResponse):
Array<{
  id: number;
  name: string;
  platformId: number;
  platformSlug: string;
  fileName: string;
  fileSize: number;
  crcHash?: string;
  md5Hash?: string;
  sha1Hash?: string;
}> {
  return response.items.map((item) => ({
    id: item.id,
    name: item.name,
    platformId: item.platform_id,
    platformSlug: item.platform_slug,
    fileName: item.file_name,
    fileSize: item.file_size,
    crcHash: item.crc_hash,
    md5Hash: item.md5_hash,
    sha1Hash: item.sha1_hash,
  }));
}

export function resolvePlatformId(platforms: Platform[], platformValue: string): number {
  const numericId = Number.parseInt(platformValue, 10);
  if (!Number.isNaN(numericId)) {
    const platform = platforms.find((p) => p.id === numericId);
    if (platform) return platform.id;
    throw new Error(`Platform ID ${platformValue} not found`);
  }

  const slugMatch = platforms.find((p) => p.slug === platformValue);
  if (slugMatch) return slugMatch.id;

  const nameMatches = platforms.filter(
    (p) => p.name.toLowerCase() === platformValue.toLowerCase(),
  );

  if (nameMatches.length === 1) {
    return nameMatches[0].id;
  }

  if (nameMatches.length > 1) {
    throw new Error(
      `Platform name "${platformValue}" is ambiguous. ` +
        `Multiple matches: ${nameMatches.map((p) => `${p.name} (ID: ${p.id})`).join(', ')}. ` +
        `Please use the platform ID or slug.`,
    );
  }

  throw new Error(
    `Platform "${platformValue}" not found. ` +
      `Use --list-platforms to see available platforms.`,
  );
}
