import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RommClient } from './client.js';

// Mock the fetch function and other Node.js APIs
global.fetch = vi.fn();
globalThis.Buffer = {
  from: vi.fn().mockImplementation((data: any) => {
    if (typeof data === 'string') {
      return new Uint8Array(data.length);
    }
    if (data instanceof ArrayBuffer) {
      return new Uint8Array(data);
    }
    if (Array.isArray(data)) {
      return new Uint8Array(data.flat());
    }
    return new Uint8Array(0);
  }),
} as any;

// Mock the checksum computation
vi.mock('../checksum/compute-checksum.js', () => ({
  computeChecksums: vi.fn().mockResolvedValue({
    crc32: '12345678',
    md5: '87654321',
    sha1: '11223344',
  }),
}));

// Mock the cache functions
vi.mock('../cache/getCachedChecksum.js', () => ({
  getCachedChecksum: vi.fn().mockResolvedValue(null),
}));

vi.mock('../cache/setCachedChecksum.js', () => ({
  setCachedChecksum: vi.fn().mockResolvedValue(undefined),
}));

describe('RommClient uploadRom', () => {
  let client: RommClient;

  beforeEach(() => {
    // Reset mocks before each test
    vi.clearAllMocks();

    client = new RommClient({
      baseUrl: 'http://localhost:3000',
      username: 'testuser',
      password: 'testpass',
      authCacheEnabled: false,
      authReauthSkewSeconds: 60,
      requestTimeoutSeconds: 30,
      retryCount: 3,
    });
  });

  it('should construct multipart form data correctly', async () => {
    // Mock successful authentication
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
    });

    // Mock CSRF token fetch
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      headers: new Headers({
        'X-CSRFToken': 'csrf-token-123',
      }),
    });

    // Mock file reading
    globalThis.import = {
      meta: { url: 'file:///test.js' },
      then: vi.fn(),
    } as any;

    (globalThis.import as any).then.mockResolvedValue({
      readFile: vi.fn().mockResolvedValue(Buffer.from('test rom data')),
    });

    // Mock successful upload response
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      text: async () => 'OK',
    });

    await client.authenticate();
    await client.uploadRom({
      filePath: '/path/to/test.rom',
      platformId: 1,
      filename: 'test.rom',
    });

    // Verify the fetch was called with correct parameters
    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/roms',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
          'X-Upload-Platform': '1',
          'X-Upload-Filename': 'test.rom',
          'Content-Type': expect.stringContaining('multipart/form-data'),
        }),
        body: expect.any(Body),
      }),
    );
  });

  it('should handle authentication errors', async () => {
    // Mock authentication failure
    (global.fetch as any).mockResolvedValueOnce({
      ok: false,
      text: async () => 'Invalid credentials',
    });

    await expect(client.authenticate()).rejects.toThrow(
      'Authentication failed: 401 Invalid credentials',
    );
  });

  it('should handle network errors with retry', async () => {
    // Mock initial failure then success
    let callCount = 0;
    (global.fetch as any).mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.reject(new Error('Network error'));
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
      });
    });

    await client.authenticate();
    expect(callCount).toBe(2); // Should retry once
  });

  it('should detect duplicate files by checksum', async () => {
    // Mock successful authentication
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
    });

    // Mock CSRF token fetch
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      headers: new Headers({
        'X-CSRFToken': 'csrf-token-123',
      }),
    });

    // Mock file reading
    globalThis.import = {
      meta: { url: 'file:///test.js' },
      then: vi.fn(),
    } as any;

    (globalThis.import as any).then.mockResolvedValue({
      readFile: vi.fn().mockResolvedValue(Buffer.from('test rom data')),
    });

    // Mock existing files response
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        items: [
          {
            id: 1,
            name: 'existing.rom',
            platform_id: 1,
            platform_slug: 'nes',
            file_name: 'existing.rom',
            file_size: 1024,
            crc_hash: '12345678',
            md5_hash: '87654321',
            sha1_hash: '11223344',
          },
        ],
      }),
    });

    // Mock successful upload response
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      text: async () => 'OK',
    });

    await client.authenticate();

    await expect(
      client.uploadRom({
        filePath: '/path/to/test.rom',
        platformId: 1,
        filename: 'test.rom',
      }),
    ).rejects.toThrow('File with the same checksum already exists in RomM');
  });

  it('should handle CSRF token fetch failures gracefully', async () => {
    // Mock successful authentication
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
    });

    // Mock CSRF token fetch failure
    (global.fetch as any).mockResolvedValueOnce({
      ok: false,
      text: async () => 'CSRF token fetch failed',
    });

    // Mock file reading
    globalThis.import = {
      meta: { url: 'file:///test.js' },
      then: vi.fn(),
    } as any;

    (globalThis.import as any).then.mockResolvedValue({
      readFile: vi.fn().mockResolvedValue(Buffer.from('test rom data')),
    });

    // Mock successful upload response
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      text: async () => 'OK',
    });

    await client.authenticate();

    // Should still proceed with upload even if CSRF token fetch fails
    await expect(
      client.uploadRom({
        filePath: '/path/to/test.rom',
        platformId: 1,
        filename: 'test.rom',
      }),
    ).resolves.toBeUndefined();
  });
});
