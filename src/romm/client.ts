/**
 * ROMM API client
 * API wrapper for auth, search, upload, retries, errors
 */

import { AuthTokenCache, Platform, RomLookupResult } from '../types.js';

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

export class RommClient {
  private _options: RommClientOptions;
  private _tokenCache?: AuthTokenCache;

  constructor(options: RommClientOptions) {
    this._options = options;
    this._tokenCache = undefined;
  }

  /**
   * Authenticate with ROMM
   * Uses cached token if available and valid
   */
  async authenticate(): Promise<void> {
    // TODO: Phase 3 implementation
    console.log('[romm-client] Authenticating...');
  }

  /**
   * Get all platforms
   */
  async getPlatforms(): Promise<Platform[]> {
    // TODO: Phase 3 implementation
    console.log('[romm-client] Fetching platforms...');
    return [];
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
    // TODO: Phase 3 implementation
    console.log('[romm-client] Looking up ROM by hash...', options);
    return { exists: false };
  }

  /**
   * Upload a ROM file
   */
  async uploadRom(options: {
    filePath: string;
    platformId: number;
    filename: string;
  }): Promise<void> {
    // TODO: Phase 4 implementation
    console.log('[romm-client] Uploading ROM...', options);
  }
}
