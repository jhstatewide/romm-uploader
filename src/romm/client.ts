/**
 * ROMM API client
 * API wrapper for auth, search, upload, retries, errors
 */

import { AuthTokenCache, Platform, RomLookupResult, RomDetails } from '../types.js';

export interface RommClientOptions {
  baseUrl: string;
  username: string;
  password?: string;
  authCacheEnabled: boolean;
  authCachePath?: string;
  authReauthSkewSeconds: number;
  requestTimeoutSeconds: number;
  retryCount: number;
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

export class RommClient {
  private _options: RommClientOptions;
  private _tokenCache?: AuthTokenCache;
  private _accessToken?: string;

  constructor(options: RommClientOptions) {
    this._options = options;
    this._tokenCache = undefined;
  }

  /**
   * Get the full API URL for a path
   */
  private _getUrl(path: string): string {
    const base = this._options.baseUrl.replace(/\/$/, '');
    return `${base}/api${path}`;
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
      'Authorization': `Bearer ${this._accessToken}`,
    };

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this._options.requestTimeoutSeconds * 1000
    );

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });

      // Handle 401 - try to re-authenticate once
      if (response.status === 401) {
        this._accessToken = undefined;
        await this.authenticate();
        
        // Retry the request
        return fetch(url, {
          ...options,
          headers: {
            ...options.headers,
            'Authorization': `Bearer ${this._accessToken}`,
          },
        });
      }

      return response;
    } finally {
      clearTimeout(timeout);
    }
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

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this._options.requestTimeoutSeconds * 1000
    );

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
        signal: controller.signal,
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Authentication failed: ${response.status} ${error}`);
      }

      const data = await response.json() as TokenResponse;
      this._accessToken = data.access_token;

      // Cache token if enabled
      if (this._options.authCacheEnabled) {
        this._tokenCache = {
          accessToken: data.access_token,
          tokenType: data.token_type,
          expiresAtEpochMs: Date.now() + (data.expires * 1000),
          issuedAtEpochMs: Date.now(),
        };
        // TODO: Persist to disk
      }
    } catch (error) {
      if (error instanceof Error) {
        if (error.name === 'TypeError' && error.message.includes('fetch failed')) {
          throw new Error(`Cannot connect to ${this._options.baseUrl}. Is the RomM server running?`);
        }
        if (error.name === 'AbortError') {
          throw new Error(`Request timed out after ${this._options.requestTimeoutSeconds}s`);
        }
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Get all platforms
   */
  async getPlatforms(): Promise<Platform[]> {
    const response = await this._fetch('/platforms');

    if (!response.ok) {
      throw new Error(`Failed to fetch platforms: ${response.status}`);
    }

    const data = await response.json() as RommPlatformResponse[];
    
    return data.map(p => ({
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

    const data = await response.json() as RomDetails;
    return { exists: true, rom: data };
  }

  /**
   * Upload a ROM file
   */
  async uploadRom(options: {
    filePath: string;
    platformId: number;
    filename: string;
  }): Promise<void> {
    // TODO: Phase 4 implementation - requires file reading
    console.log('[romm-client] Uploading ROM...', options);
  }
}
