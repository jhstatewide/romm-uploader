import { AuthTokenCache } from '../types.js';
import { clearCachedToken, getCachedToken, setCachedToken } from './auth-cache.js';
import { TokenResponse } from './client-types.js';
import { RommClientOptions } from './client.js';

interface RommSessionDeps {
  fetchWithRetry: (url: string, options: RequestInit) => Promise<Response>;
  getUrl: (path: string) => string;
}

/**
 * Manages auth/session state for the RomM API client.
 */
export class RommSession {
  private _options: RommClientOptions;
  private _deps: RommSessionDeps;
  private _tokenCache?: AuthTokenCache;
  private _accessToken?: string;
  private _authAttempted = false;

  constructor(options: RommClientOptions, deps: RommSessionDeps) {
    this._options = options;
    this._deps = deps;
    this._tokenCache = undefined;
  }

  get accessToken(): string | undefined {
    return this._accessToken;
  }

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

  async ensureAuthenticated(): Promise<string> {
    if (!this._accessToken) {
      await this.authenticate();
    }

    return this._accessToken!;
  }

  async authenticate(): Promise<void> {
    if (!this._options.password) {
      throw new Error('Password required for authentication');
    }

    const url = this._deps.getUrl('/token');
    const body = new URLSearchParams({
      grant_type: 'password',
      username: this._options.username,
      password: this._options.password,
      scope: 'roms.read roms.write platforms.read',
    });

    try {
      const response = await this._deps.fetchWithRetry(url, {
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
          throw new Error(`Cannot connect to ${this._options.baseUrl}. Is the RomM server running?`);
        }
      }

      throw error;
    }
  }

  async fetch(path: string, options: RequestInit = {}): Promise<Response> {
    const accessToken = await this.ensureAuthenticated();
    const url = this._deps.getUrl(path);
    const headers = {
      ...options.headers,
      Authorization: `Bearer ${accessToken}`,
    };

    const response = await this._deps.fetchWithRetry(url, { ...options, headers });

    if (response.status === 401 && !this._authAttempted) {
      this._authAttempted = true;
      this._accessToken = undefined;

      await clearCachedToken(this._options.baseUrl, this._options.username, {
        enabled: this._options.authCacheEnabled,
        cachePath: this._options.authCachePath,
        reauthSkewSeconds: this._options.authReauthSkewSeconds,
      });

      await this.authenticate();
      const retryAccessToken = await this.ensureAuthenticated();

      return this._deps.fetchWithRetry(url, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${retryAccessToken}`,
        },
      });
    }

    this._authAttempted = false;
    return response;
  }
}
