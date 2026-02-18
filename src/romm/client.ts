/**
 * ROMM API client
 * API wrapper for auth, search, upload, retries, errors
 */

import { AuthTokenCache, Platform, RomLookupResult } from '../types.js';
import { getCachedToken, setCachedToken, clearCachedToken } from './auth-cache.js';
import { fetchWithRetry } from './client-http.js';
import {
  mapFilesByFilename,
  mapLookupResult,
  mapPlatforms,
  resolvePlatformId,
} from './client-mappers.js';
import { RommFilesResponse, RommPlatformResponse, RommRomResponse, TokenResponse } from './client-types.js';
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
  private _tokenCache?: AuthTokenCache;
  private _accessToken?: string;
  private _authAttempted = false;

  constructor(options: RommClientOptions) {
    this._options = options;
    this._tokenCache = undefined;
  }

  /**
   * Initialize client - check for cached token
   */
  async initialize(): Promise<void> {
    if (!this._options.authCacheEnabled) return;

    const cached = await getCachedToken(this._options.baseUrl, this._options.username, {
      enabled: this._options.authCacheEnabled,
      cachePath: this._options.authCachePath,
      reauthSkewSeconds: this._options.authReauthSkewSeconds,
    });

    if (cached) {
      this._tokenCache = cached;
      this._accessToken = cached.accessToken;
    }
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
    if (!this._accessToken) {
      await this.authenticate();
    }

    const url = this._getUrl(path);
    const headers = {
      ...options.headers,
      Authorization: `Bearer ${this._accessToken}`,
    };

    const response = await this._fetchWithRetry(url, { ...options, headers });

    if (response.status === 401 && !this._authAttempted) {
      this._authAttempted = true;
      this._accessToken = undefined;

      await clearCachedToken(this._options.baseUrl, this._options.username, {
        enabled: this._options.authCacheEnabled,
        cachePath: this._options.authCachePath,
        reauthSkewSeconds: this._options.authReauthSkewSeconds,
      });

      await this.authenticate();

      return this._fetchWithRetry(url, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${this._accessToken}`,
        },
      });
    }

    this._authAttempted = false;
    return response;
  }

  /**
   * Authenticate with ROMM
   */
  async authenticate(): Promise<void> {
    if (!this._options.password) {
      throw new Error('Password required for authentication');
    }

    const url = this._getUrl('/token');
    const body = new URLSearchParams({
      grant_type: 'password',
      username: this._options.username,
      password: this._options.password,
      scope: 'roms.read roms.write platforms.read',
    });

    try {
      const response = await this._fetchWithRetry(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Authentication failed: ${response.status} ${error}`);
      }

      const data = (await response.json()) as TokenResponse;
      this._accessToken = data.access_token;

      if (this._options.authCacheEnabled) {
        this._tokenCache = {
          accessToken: data.access_token,
          tokenType: data.token_type,
          expiresAtEpochMs: Date.now() + data.expires * 1000,
          issuedAtEpochMs: Date.now(),
        };

        await setCachedToken(this._options.baseUrl, this._options.username, this._tokenCache, {
          enabled: this._options.authCacheEnabled,
          cachePath: this._options.authCachePath,
          reauthSkewSeconds: this._options.authReauthSkewSeconds,
        });
      }
    } catch (error) {
      if (error instanceof Error) {
        if (error.name === 'TypeError' && error.message.includes('fetch failed')) {
          throw new Error(
            `Cannot connect to ${this._options.baseUrl}. Is the RomM server running?`,
          );
        }
      }
      throw error;
    }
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
          Authorization: `Bearer ${this._accessToken}`,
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

    if (!this._accessToken) {
      await this.authenticate();
    }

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
    const headers = createUploadHeaders(this._accessToken!, platformId, filename, csrfToken);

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
    if (!this._accessToken) {
      await this.authenticate();
    }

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
