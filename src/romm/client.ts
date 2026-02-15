/**
 * ROMM API client
 * API wrapper for auth, search, upload, retries, errors
 */

import { AuthTokenCache, Platform, RomLookupResult } from '../types.js';
import { getCachedToken, setCachedToken, clearCachedToken } from './auth-cache.js';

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

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires: number;
  refresh_token?: string;
}

interface RommPlatformResponse {
  id: number;
  slug: string;
  fs_slug: string;
  name: string;
  custom_name?: string;
}

interface RommRomResponse {
  id: number;
  name: string;
  platform_id: number;
  platform_slug: string;
  file_name: string;
  file_size: number;
  crc_hash?: string;
  md5_hash?: string;
  sha1_hash?: string;
  ra_hash?: string;
}

// Retryable HTTP status codes
const RETRYABLE_STATUS_CODES = [408, 429, 500, 502, 503, 504];

/**
 * Calculate exponential backoff delay
 */
function calculateBackoff(attempt: number): number {
  const baseDelay = 500; // 500ms
  const maxDelay = 5000; // 5 seconds
  const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
  // Add jitter (±10%)
  const jitter = delay * 0.1 * (Math.random() * 2 - 1);
  return delay + jitter;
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
  private async _fetchWithRetry(url: string, options: RequestInit, attempt = 0): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this._options.requestTimeoutSeconds * 1000,
    );

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      // Check if we should retry
      if (
        this._options.retryCount > 0 &&
        attempt < this._options.retryCount &&
        (RETRYABLE_STATUS_CODES.includes(response.status) || !response.ok)
      ) {
        const delay = calculateBackoff(attempt);
        await new Promise((resolve) => setTimeout(resolve, delay));
        return this._fetchWithRetry(url, options, attempt + 1);
      }

      return response;
    } catch (error) {
      // Retry on network errors
      if (
        this._options.retryCount > 0 &&
        attempt < this._options.retryCount &&
        error instanceof Error &&
        (error.name === 'TypeError' || error.name === 'FetchError')
      ) {
        const delay = calculateBackoff(attempt);
        await new Promise((resolve) => setTimeout(resolve, delay));
        return this._fetchWithRetry(url, options, attempt + 1);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Make an authenticated API request
   */
  private async _fetch(path: string, options: RequestInit = {}): Promise<Response> {
    // Ensure we're authenticated
    if (!this._accessToken) {
      await this.authenticate();
    }

    const url = this._getUrl(path);
    const headers = {
      ...options.headers,
      Authorization: `Bearer ${this._accessToken}`,
    };

    const response = await this._fetchWithRetry(url, { ...options, headers });

    // Handle 401 - try to re-authenticate once
    if (response.status === 401 && !this._authAttempted) {
      this._authAttempted = true;
      this._accessToken = undefined;

      // Clear invalid cache
      await clearCachedToken(this._options.baseUrl, this._options.username, {
        enabled: this._options.authCacheEnabled,
        cachePath: this._options.authCachePath,
        reauthSkewSeconds: this._options.authReauthSkewSeconds,
      });

      await this.authenticate();

      // Retry the request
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

      // Cache token if enabled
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

    // Check if it's a numeric ID
    const numericId = Number.parseInt(platformValue, 10);
    if (!Number.isNaN(numericId)) {
      const platform = platforms.find((p) => p.id === numericId);
      if (platform) return platform.id;
      throw new Error(`Platform ID ${platformValue} not found`);
    }

    // Try exact slug match (case-sensitive)
    const slugMatch = platforms.find((p) => p.slug === platformValue);
    if (slugMatch) return slugMatch.id;

    // Try exact name match (case-insensitive)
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

  /**
   * Get all platforms
   */
  async getPlatforms(): Promise<Platform[]> {
    const response = await this._fetch('/platforms');

    if (!response.ok) {
      throw new Error(`Failed to fetch platforms: ${response.status}`);
    }

    const data = (await response.json()) as RommPlatformResponse[];

    return data.map((p) => ({
      id: p.id,
      slug: p.slug,
      fsSlug: p.fs_slug,
      name: p.name,
      customName: p.custom_name,
    }));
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
    return {
      exists: true,
      rom: {
        id: data.id,
        name: data.name,
        platformId: data.platform_id,
        platformSlug: data.platform_slug,
        fileName: data.file_name,
        fileSize: data.file_size,
        crcHash: data.crc_hash,
        md5Hash: data.md5_hash,
        sha1Hash: data.sha1_hash,
        raHash: data.ra_hash,
      },
    };
  }

  /**
   * Fetch CSRF token from RomM
   */
  private async _fetchCsrfToken(): Promise<string | null> {
    try {
      // Make a GET request to get the CSRF token
      const response = await this._fetchWithRetry(this._getUrl('/platforms'), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this._accessToken}`,
        },
      });

      if (!response.ok) return null;

      // Try to get CSRF token from response headers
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

    // Ensure we're authenticated
    if (!this._accessToken) {
      await this.authenticate();
    }

    // Fetch CSRF token
    const csrfToken = await this._fetchCsrfToken();

    // Import computeChecksums from the checksum module
    const { computeChecksums } = await import('../checksum/compute-checksum.js');

    // Get checksums before creating form data
    const checksums = await computeChecksums(filePath, ['crc32', 'md5', 'sha1']);

    // Check for pre-existing duplicates by checksum to provide immediate user-friendly error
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
          // Build a friendly error message listing matched file names
          const duplicateNames = duplicateMatches.map((f) => f.fileName).join(', ');
          throw new Error(
            `❌ File with the same checksum already exists in RomM: ${duplicateNames}`,
          );
        }
      } catch (error) {
        // If lookup fails, proceed to attempt upload; we don't want to block entire operation on a single API failure
        if (!(error instanceof Error && error.message.includes('404'))) {
          console.warn(
            `⚠️  Warning: Duplicate check failed but proceeding with upload. Details: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        }
      }
    }

    // Read file as buffer
    const { readFile } = await import('fs/promises');
    const fileData = await readFile(filePath);

    // Create multipart form data
    const boundary = `----FormBoundary${Date.now()}`;
    const formData = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="${filename}"; filename="${filename}"`,
      'Content-Type: application/octet-stream',
      '',
      '',
    ].join('\r\n');

    const endBoundary = `\r\n--${boundary}--\r\n`;

    const body = Buffer.concat([Buffer.from(formData), fileData, Buffer.from(endBoundary)]);

    const url = this._getUrl('/roms');

    const headers: Record<string, string> = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${this._accessToken}`,
      'X-Upload-Platform': String(platformId),
      'X-Upload-Filename': filename,
      'X-Upload-Hash-CRC32': checksums.crc32,
      'X-Upload-Hash-MD5': checksums.md5,
      'X-Upload-Hash-SHA1': checksums.sha1,
    };

    // Add CSRF token if available
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken;
    }

    const response = await this._fetchWithRetry(url, {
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
    // Ensure we're authenticated
    if (!this._accessToken) {
      await this.authenticate();
    }

    const params = new URLSearchParams();
    params.set('filename', filename);

    const response = await this._fetch(`/roms?${params.toString()}`);

    if (!response.ok) {
      throw new Error(`Failed to get files by filename: ${response.status}`);
    }

    const data = (await response.json()) as {
      items: Array<{
        id: number;
        name: string;
        platform_id: number;
        platform_slug: string;
        file_name: string;
        file_size: number;
        crc_hash?: string;
        md5_hash?: string;
        sha1_hash?: string;
      }>;
    };

    return data.items.map((item) => ({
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
}
