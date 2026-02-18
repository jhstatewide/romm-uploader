/**
 * ROMM API client
 * API wrapper for auth, search, upload, retries, errors
 */

import { Platform, RomLookupResult } from '../types.js';
import { RommSession } from './client-session.js';
import { fetchWithRetry } from './client-http.js';
import {
  mapFilesByFilename,
  mapLookupResult,
  mapPlatforms,
  resolvePlatformId,
} from './client-mappers.js';
import { RommFilesResponse, RommPlatformResponse, RommRomResponse } from './client-types.js';
import {
  computeUploadChecksums,
  createUploadFormData,
  createUploadHeaders,
  readUploadFile,
} from './upload-utils.js';

export interface RommClientOptions {
  baseUrl: string;
  username: string;
  password?: string;
  authCacheEnabled: boolean;
  authCachePath?: string;
  authReauthSkewSeconds: number;
  requestTimeoutSeconds: number;
  retryCount: number;
  dryRun?: boolean;
}

export class RommClient {
  private _options: RommClientOptions;
  private _session: RommSession;

  constructor(options: RommClientOptions) {
    this._options = options;
    this._session = new RommSession(options, {
      fetchWithRetry: this._fetchWithRetry.bind(this),
      getUrl: this._getUrl.bind(this),
    });
  }

  /**
   * Initialize client - check for cached token
   */
  async initialize(): Promise<void> {
    await this._session.initialize();
  }

  /**
   * Get the full API URL for a path
   */
  private _getUrl(path: string): string {
    const base = this._options.baseUrl.replace(/\/$/, '');
    return `${base}/api${path}`;
  }

  /**
   * Execute fetch with retries and exponential backoff
   */
  private _fetchWithRetry(url: string, options: RequestInit): Promise<Response> {
    return fetchWithRetry(
      url,
      options,
      this._options.requestTimeoutSeconds,
      this._options.retryCount,
    );
  }

  /**
   * Make an authenticated API request
   */
  private async _fetch(path: string, options: RequestInit = {}): Promise<Response> {
    return this._session.fetch(path, options);
  }

  /**
   * Authenticate with ROMM
   */
  async authenticate(): Promise<void> {
    await this._session.authenticate();
  }

  /**
   * Resolve platform ID from slug, name, or numeric ID
   */
  async resolvePlatform(platformValue: string): Promise<number> {
    const platforms = await this.getPlatforms();
    return resolvePlatformId(platforms, platformValue);
  }

  /**
   * Get all platforms
   */
  async getPlatforms(): Promise<Platform[]> {
    const response = await this._fetch('/platforms');

    if (!response.ok) {
      throw new Error(`Failed to fetch platforms: ${response.status}`);
    }

    const data = (await response.json()) as RommPlatformResponse[];
    return mapPlatforms(data);
  }

  /**
   * Lookup ROM by hash
   */
  async lookupRomByHash(options: {
    crc32?: string;
    md5?: string;
    sha1?: string;
    raHash?: string;
  }): Promise<RomLookupResult> {
    const params = new URLSearchParams();
    if (options.crc32) params.set('crc_hash', options.crc32);
    if (options.md5) params.set('md5_hash', options.md5);
    if (options.sha1) params.set('sha1_hash', options.sha1);
    if (options.raHash) params.set('ra_hash', options.raHash);

    const response = await this._fetch(`/roms/by-hash?${params.toString()}`);

    if (response.status === 404) {
      return { exists: false };
    }

    if (!response.ok) {
      throw new Error(`Hash lookup failed: ${response.status}`);
    }

    const data = (await response.json()) as RommRomResponse;
    return mapLookupResult(data);
  }

  /**
   * Fetch CSRF token from RomM
   */
  private async _fetchCsrfToken(): Promise<string | null> {
    try {
      const response = await this._fetchWithRetry(this._getUrl('/platforms'), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this._session.accessToken}`,
        },
      });

      if (!response.ok) return null;

      const csrfToken =
        response.headers.get('x-csrftoken') ||
        response.headers.get('X-CSRFToken') ||
        response.headers.get('csrftoken');

      return csrfToken;
    } catch {
      return null;
    }
  }

  /**
   * Upload a ROM file
   */
  async uploadRom(options: {
    filePath: string;
    platformId: number;
    filename: string;
    dryRun?: boolean;
  }): Promise<void> {
    const { filePath, platformId, filename, dryRun = false } = options;

    const accessToken = await this._session.ensureAuthenticated();

    const csrfToken = await this._fetchCsrfToken();
    const checksums = await computeUploadChecksums(filePath);

    if (!dryRun) {
      try {
        const existingFiles = await this.getFilesByFilename(filename);
        const duplicateMatches = existingFiles.filter(
          (f) =>
            f.crcHash === checksums.crc32 ||
            f.md5Hash === checksums.md5 ||
            f.sha1Hash === checksums.sha1,
        );

        if (duplicateMatches.length > 0) {
          const duplicateNames = duplicateMatches.map((f) => f.fileName).join(', ');
          throw new Error(`❌ File with the same checksum already exists in RomM: ${duplicateNames}`);
        }
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.startsWith('❌ File with the same checksum already exists in RomM')
        ) {
          throw error;
        }

        if (!(error instanceof Error && error.message.includes('404'))) {
          console.warn(
            `⚠️  Warning: Duplicate check failed but proceeding with upload. Details: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        }
      }
    }

    const fileData = await readUploadFile(filePath);
    const body = createUploadFormData(fileData, filename, platformId);
    const headers = createUploadHeaders(accessToken, platformId, filename, csrfToken);

    const response = await this._fetchWithRetry(this._getUrl('/roms'), {
      method: 'POST',
      headers,
      body,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      throw new Error(`Upload failed: ${response.status} ${errorText}`);
    }
  }

  /**
   * Get files by filename
   */
  async getFilesByFilename(filename: string): Promise<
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
    }>
  > {
    await this._session.ensureAuthenticated();

    const params = new URLSearchParams();
    params.set('filename', filename);

    const response = await this._fetch(`/roms?${params.toString()}`);

    if (!response.ok) {
      throw new Error(`Failed to get files by filename: ${response.status}`);
    }

    const data = (await response.json()) as RommFilesResponse;
    return mapFilesByFilename(data);
  }
}
