import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RommClient } from './client.js';

vi.mock('../checksum/compute-checksum.js', () => ({
  computeChecksums: vi.fn().mockResolvedValue({
    crc32: '12345678',
    md5: '87654321',
    sha1: '11223344',
  }),
}));

vi.mock('fs/promises', () => ({
  readFile: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4])),
}));

describe('RommClient uploadRom', () => {
  let client: RommClient;

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();

    client = new RommClient({
      baseUrl: 'http://localhost:3000',
      username: 'testuser',
      password: 'testpass',
      authCacheEnabled: false,
      authReauthSkewSeconds: 60,
      requestTimeoutSeconds: 30,
      retryCount: 0,
    });
  });

  it('should construct multipart form data correctly', async () => {
    (global.fetch as unknown as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({
          'X-CSRFToken': 'csrf-token-123',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ items: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => 'OK',
      });

    await client.authenticate();
    await client.uploadRom({
      filePath: '/path/to/test.rom',
      platformId: 1,
      filename: 'test.rom',
    });

    const uploadCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (call) => call[0] === 'http://localhost:3000/api/roms' && call[1]?.method === 'POST',
    );

    expect(uploadCall).toBeDefined();

    const requestOptions = uploadCall?.[1] as RequestInit;
    const headers = requestOptions.headers as Record<string, string>;
    const body = requestOptions.body as FormData;

    expect(headers.Authorization).toBe('Bearer test-token');
    expect(headers['X-Upload-Platform']).toBe('1');
    expect(headers['X-Upload-Filename']).toBe('test.rom');
    expect(headers['X-CSRFToken']).toBe('csrf-token-123');
    expect(headers['Content-Type']).toBeUndefined();

    expect(body).toBeInstanceOf(FormData);
    expect(body.has('test.rom')).toBe(true);
    expect(body.has('file')).toBe(false);
  });

  it('should handle authentication errors', async () => {
    (global.fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => 'Invalid credentials',
    });

    await expect(client.authenticate()).rejects.toThrow(
      'Authentication failed: 401 Invalid credentials',
    );
  });

  it('should handle network errors with retry', async () => {
    const retryClient = new RommClient({
      baseUrl: 'http://localhost:3000',
      username: 'testuser',
      password: 'testpass',
      authCacheEnabled: false,
      authReauthSkewSeconds: 60,
      requestTimeoutSeconds: 30,
      retryCount: 1,
    });

    let callCount = 0;
    (global.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.reject(new TypeError('Network error'));
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
      });
    });

    await retryClient.authenticate();
    expect(callCount).toBe(2);
  });

  it('should re-authenticate once on 401 and retry request', async () => {
    (global.fetch as unknown as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'token-1',
          expires: 3600,
          token_type: 'Bearer',
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'token-2',
          expires: 3600,
          token_type: 'Bearer',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [],
      });

    const platforms = await client.getPlatforms();

    expect(platforms).toEqual([]);
    expect((global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(4);

    const firstPlatformsCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[1];
    const secondPlatformsCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[3];

    expect(firstPlatformsCall[1].headers.Authorization).toBe('Bearer token-1');
    expect(secondPlatformsCall[1].headers.Authorization).toBe('Bearer token-2');
  });

  it('should detect duplicate files by checksum', async () => {
    (global.fetch as unknown as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({
          'X-CSRFToken': 'csrf-token-123',
        }),
      })
      .mockResolvedValueOnce({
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
    (global.fetch as unknown as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'test-token', expires: 3600, token_type: 'Bearer' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        text: async () => 'CSRF token fetch failed',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ items: [] }),
      })
      .mockResolvedValueOnce({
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
    ).resolves.toBeUndefined();
  });
});
