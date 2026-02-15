import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resolveConfig, validateConfig, defaults } from '../../src/config.js';

describe('config', () => {
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('resolveConfig', () => {
    it('should use defaults for unspecified options', () => {
      const config = resolveConfig({
        baseUrl: 'http://test.com',
        username: 'test',
      });

      expect(config.cacheEnabled).toBe(defaults.cacheEnabled);
      expect(config.cacheMaxMb).toBe(defaults.cacheMaxMb);
      expect(config.retryCount).toBe(defaults.retryCount);
    });

    it('should use CLI options over defaults', () => {
      const config = resolveConfig({
        baseUrl: 'http://test.com',
        username: 'test',
        retryCount: 5,
      });

      expect(config.retryCount).toBe(5);
    });

    it('should use environment variables when CLI options not provided', () => {
      process.env.ROMM_BASE_URL = 'http://env-test.com';
      process.env.ROMM_USERNAME = 'env-user';

      const config = resolveConfig({});

      expect(config.baseUrl).toBe('http://env-test.com');
      expect(config.username).toBe('env-user');
    });

    it('should prefer CLI options over environment variables', () => {
      process.env.ROMM_BASE_URL = 'http://env-test.com';

      const config = resolveConfig({
        baseUrl: 'http://cli-test.com',
        username: 'test',
      });

      expect(config.baseUrl).toBe('http://cli-test.com');
    });
  });

  describe('validateConfig', () => {
    it('should return errors for missing required fields', () => {
      const config = resolveConfig({});
      const errors = validateConfig(config);

      expect(errors).toContain('Missing required option: --base-url (or ROMM_BASE_URL env var)');
      expect(errors).toContain('Missing required option: --username (or ROMM_USERNAME env var)');
    });

    it('should return empty array for valid config', () => {
      const config = resolveConfig({
        baseUrl: 'http://test.com',
        username: 'test',
      });
      const errors = validateConfig(config);

      expect(errors).toHaveLength(0);
    });
  });
});
