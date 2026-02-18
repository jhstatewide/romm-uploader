/**
 * Shared HTTP retry behavior for RomM client operations.
 */

const RETRYABLE_STATUS_CODES = [408, 429, 500, 502, 503, 504];

function calculateBackoff(attempt: number): number {
  const baseDelay = 500;
  const maxDelay = 5000;
  const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
  const jitter = delay * 0.1 * (Math.random() * 2 - 1);
  return delay + jitter;
}

export async function fetchWithRetry(
  url: string,
  options: RequestInit,
  requestTimeoutSeconds: number,
  retryCount: number,
  attempt = 0,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutSeconds * 1000);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });

    if (
      retryCount > 0 &&
      attempt < retryCount &&
      (RETRYABLE_STATUS_CODES.includes(response.status) || !response.ok)
    ) {
      const delay = calculateBackoff(attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithRetry(url, options, requestTimeoutSeconds, retryCount, attempt + 1);
    }

    return response;
  } catch (error) {
    if (
      retryCount > 0 &&
      attempt < retryCount &&
      error instanceof Error &&
      (error.name === 'TypeError' || error.name === 'FetchError')
    ) {
      const delay = calculateBackoff(attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithRetry(url, options, requestTimeoutSeconds, retryCount, attempt + 1);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
