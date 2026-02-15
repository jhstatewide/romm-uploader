# RomM Upload API Documentation

## Overview

This document provides detailed information about RomM's upload API endpoints, requirements, and best practices for integrating with RomM's ROM management system.

## Authentication

RomM uses Bearer token authentication for all API endpoints. To authenticate:

```typescript
POST /api/token
Content-Type: application/x-www-form-urlencoded

grant_type=password&username={username}&password={password}&scope=roms.read roms.write platforms.read
```

**Response:**
```json
{
  "access_token": "string",
  "token_type": "Bearer", 
  "expires": 3600,
  "refresh_token": "string"
}
```

**Headers Required:**
- `Authorization: Bearer {access_token}`
- `Content-Type: application/x-www-form-urlencoded`

## Upload Endpoint

### URL
```
POST /api/roms
```

### Authentication Headers
- `Authorization: Bearer {access_token}`

### Additional Upload Headers
- `X-Upload-Platform: {platform_id}` (required)
- `X-Upload-Filename: {filename}` (required)
- `X-CSRFToken: {csrf_token}` (required - obtained from GET `/api/platforms` response headers)

### Content-Type
```
Content-Type: multipart/form-data; boundary={boundary}
```

### Request Body Format

The request body must be a properly formatted multipart/form-data with the following structure:

```
------FormBoundary{timestamp}
Content-Disposition: form-data; name="file"; filename="{filename}"
Content-Type: application/octet-stream

{file_data}
------FormBoundary{timestamp}--
```

### File Data Requirements

**Required Parameters:**
- `file`: The actual ROM file data (binary)
- `platform_id`: Numeric ID of the platform (e.g., 1 for NES, 2 for SNES)
- `filename`: Name of the file as it should appear in RomM

**Required Headers:**
- `X-Upload-Platform`: Numeric platform ID
- `X-Upload-Filename`: The filename being uploaded
- `X-CSRFToken`: CSRF token obtained from GET `/api/platforms` response headers

## Platform Resolution

Before uploading, you need to resolve the platform ID. Use the `/api/platforms` endpoint:

```typescript
GET /api/platforms
```

**Response:**
```json
[
  {
    "id": 1,
    "slug": "nes",
    "fs_slug": "nes", 
    "name": "Nintendo Entertainment System",
    "custom_name": null
  },
  {
    "id": 2,
    "slug": "snes",
    "fs_slug": "snes",
    "name": "Super Nintendo Entertainment System", 
    "custom_name": null
  }
]
```

**Platform Resolution Logic:**
1. Try numeric ID match first
2. Then exact slug match (case-sensitive)
3. Finally case-insensitive name match
4. Return error if no match found

## Checksum Validation

RomM supports duplicate detection using multiple checksum algorithms:

### Supported Algorithms
- **CRC32**: `crc_hash`
- **MD5**: `md5_hash` 
- **SHA1**: `sha1_hash`
- **RetroAchievements**: `ra_hash`

### Checksum Computation
```typescript
const checksums = await computeChecksums(filePath, ['crc32', 'md5', 'sha1']);
```

**Response for existing files:**
```json
{
  "exists": true,
  "rom": {
    "id": 123,
    "name": "Super Mario Bros",
    "platform_id": 1,
    "platform_slug": "nes",
    "file_name": "super_mario_bros.nes",
    "file_size": 262144,
    "crc_hash": "12345678",
    "md5_hash": "87654321", 
    "sha1_hash": "11223344",
    "ra_hash": null
  }
}
```

**Response for non-existent files:**
```json
{
  "exists": false
}
```

## CSRF Token Handling

RomM requires CSRF tokens for state-changing operations. To obtain a CSRF token:

```typescript
GET /api/platforms
Authorization: Bearer {access_token}
```

**Response Headers (if successful):**
- `X-CSRFToken: {token}`
- `X-CSRFToken`: Alternative header name
- `csrftoken`: Alternative header name

**Fallback**: If no CSRF token is available, the upload will still proceed but without CSRF protection.

## Error Handling

### Common HTTP Status Codes

**400 Bad Request**
- Missing required parameters
- Invalid platform_id
- File format not supported

**401 Unauthorized** 
- Invalid or expired authentication token
- Insufficient permissions

**403 Forbidden**
- Authenticated but lacks write permissions
- Platform restrictions

**404 Not Found**
- Platform not found
- ROM not found (for lookup operations)

**409 Conflict**
- File with same checksum already exists
- Duplicate filename on platform

**413 Payload Too Large**
- File exceeds maximum size limit

**429 Too Many Requests**
- Rate limiting exceeded

### Error Response Format
```json
{
  "error": "string",
  "message": "Detailed error description"
}
```

## Upload Workflow

### Step-by-Step Process

1. **Authenticate**: Obtain access token via password grant
2. **Resolve Platform**: Get platform ID using resolvePlatform()
3. **Compute Checksums**: Generate file checksums for duplicate detection
4. **Check Duplicates**: Lookup existing files by filename
5. **Upload File**: POST to /api/roms with multipart data
6. **Handle Response**: Process success/failure response

### Retry Logic

The implementation includes exponential backoff retry for:
- Network errors (TypeError, FetchError)
- HTTP 408, 429, 500, 502, 503, 504 status codes
- Maximum retry count configurable (default: 3 attempts)

## File Size Limits

RomM server may enforce file size limits. It's recommended to add pre-upload validation, but actual limits are configured on the server side and may vary by installation:

```typescript
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB (recommended default)
if (fileSize > MAX_FILE_SIZE) {
  throw new Error('File too large');
}
```

## Testing Strategy

### Unit Tests
- Mock fetch API for endpoint testing
- Test multipart form data construction
- Verify authentication headers
- Test error scenarios and retry logic

### Integration Tests
- Test against test RomM instance
- Verify actual file uploads work correctly
- Test platform resolution with real data
- Validate checksum computation

## Security Considerations

1. **Token Storage**: Store tokens securely, implement token refresh
2. **Input Validation**: Validate file paths and sizes before upload
3. **Checksum Verification**: Always verify file integrity
4. **CSRF Protection**: Include CSRF token in upload requests to prevent cross-site request forgery
5. **Error Handling**: Don't leak sensitive information in error messages
6. **Rate Limiting**: Respect API rate limits to avoid being blocked

## Configuration Options

### Client Options
```typescript
interface RommClientOptions {
  baseUrl: string;                    // RomM instance URL
  username: string;                   // Authentication username
  password?: string;                  // Authentication password
  authCacheEnabled: boolean;          // Enable token caching
  authCachePath?: string;             // Token cache location
  authReauthSkewSeconds: number;     // Token refresh threshold
  requestTimeoutSeconds: number;     // Request timeout
  retryCount: number;                 // Retry attempts
  dryRun?: boolean;                   // Test mode (no actual uploads)
}
```

### Environment Variables
- `ROMM_BASE_URL`: Base URL for RomM instance
- `ROMM_USERNAME`: Authentication username
- `ROMM_PASSWORD`: Authentication password
- `ROMM_AUTH_CACHE_ENABLED`: Enable authentication caching
- `ROMM_REQUEST_TIMEOUT`: Request timeout in seconds
- `ROMM_RETRY_COUNT`: Number of retry attempts

## Troubleshooting

### Common Issues

1. **Authentication Failures**
   - Verify credentials are correct
   - Check token expiration
   - Ensure proper scope permissions

2. **Upload Failures**
   - Validate file format and size
   - Check platform ID resolution
   - Verify network connectivity

3. **Duplicate Detection**
   - Confirm checksum algorithms match RomM's expectations
   - Check for pre-existing files with same checksum

4. **CSRF Token Issues**
   - Ensure token fetch succeeds before upload
   - Handle token expiration gracefully
   - Consider disabling CSRF protection if issues persist

### Debug Logging

Enable verbose logging to troubleshoot issues:
```typescript
await client.uploadRom({
  filePath: '/path/to/file',
  platformId: 1,
  filename: 'test.nes',
  dryRun: false,
  verbose: true  // Enable detailed logging
});
```

## API Version Compatibility

This documentation is based on RomM's current API implementation. Always check for:
- API version compatibility (v1, v2, etc.)
- Breaking changes between versions
- Deprecation notices for endpoints
- Updated authentication requirements

## References

- RomM GitHub Repository: [https://github.com/rommapp/romm](https://github.com/rommapp/romm)
- RomM Documentation: [https://docs.romm.app](https://docs.romm.app)
- API Reference: `/api/docs` or `/api/redoc` on your RomM instance

---

*This documentation was generated based on analysis of the RomM upload implementation and best practices for REST API integration.*