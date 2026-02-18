import { RommClient } from '../romm/client.js';
import { CliOptions } from '../types.js';

/**
 * Create and initialize RomM client
 */
export async function createClient(config: CliOptions): Promise<RommClient> {
  const client = new RommClient({
    baseUrl: config.baseUrl,
    username: config.username,
    password: config.password,
    authCacheEnabled: config.authCacheEnabled,
    authCachePath: config.authCachePath,
    authReauthSkewSeconds: config.authReauthSkewSeconds,
    requestTimeoutSeconds: config.requestTimeoutSeconds,
    retryCount: config.retryCount,
  });

  await client.initialize();
  return client;
}
