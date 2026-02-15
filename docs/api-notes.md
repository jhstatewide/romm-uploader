# ROMM API Notes

> **Version**: Based on RomM v4.5.0+ (December 2025)
> **Source**: GitHub rommapp/romm repository

## Overview

RomM exposes a comprehensive REST API for managing ROM collections. This document captures the essential endpoints required for the romm-uploader CLI tool.

---

## Base URL

```
http(s)://your-instance:3000/api
```

Both HTTP and HTTPS are supported. HTTPS is recommended for production use.

---

## Authentication

RomM supports two authentication methods:

### 1. OAuth2 Password Bearer (Recommended)

**Endpoint**: `POST /api/token`

**Request** (application/x-www-form-urlencoded):
```
grant_type=password
username=<username>
password=<password>
scope=roms.read roms.write platforms.read
```

**Response** (JSON):
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "expires": 1800,
  "refresh_token": "eyJhbGciOiJIUzI1NiIs..."
}
```

**Token Details**:
- `access_token`: Valid for **30 minutes** (1800 seconds)
- `refresh_token`: Valid for **7 days** (604800 seconds)
- Token type: JWT Bearer

**Scope Requirements**:
- `roms.read` - Required for hash lookup
- `roms.write` - Required for uploading ROMs
- `platforms.read` - Required for platform listing

**Refresh Token Flow**:
```
POST /api/token
grant_type=refresh_token
refresh_token=<refresh_token>
scope=roms.read roms.write
```

### 2. Basic Authentication

For scripts that need simple auth:
```bash
curl -u username:password http://your-instance:3000/api/platforms
```

**Note**: Basic auth sends credentials with every request. OAuth2 is preferred for the CLI.

---

## API Endpoints

### 1. Platform Discovery

**Endpoint**: `GET /api/platforms`

**Authentication**: Required (OAuth2 Bearer or Basic)

**Required Scope**: `platforms.read`

**Query Parameters**:
- `updated_after` (optional): ISO 8601 datetime with timezone for filtering

**Response** (JSON array):
```json
[
  {
    "id": 1,
    "slug": "gba",
    "fs_slug": "gba",
    "name": "Game Boy Advance",
    "custom_name": null,
    "aspect_ratio": "4:3",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  },
  {
    "id": 2,
    "slug": "snes",
    "fs_slug": "snes",
    "name": "Super Nintendo Entertainment System",
    "custom_name": null,
    "aspect_ratio": "4:3",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
]
```

**Key Fields**:
- `id`: Numeric platform ID (used for uploads)
- `slug`: URL-friendly identifier (case-sensitive)
- `fs_slug`: Filesystem folder name
- `name`: Human-readable platform name

**Platform Resolution Strategy** (CLI implementation):
1. If `--platform` is numeric → treat as `id`
2. If `--platform` matches `slug` exactly (case-sensitive) → use that platform
3. If `--platform` matches `name` exactly (case-insensitive) → use that platform
4. If multiple name matches → error (ambiguous, require numeric ID)
5. If no matches → error (platform not found)

---

### 2. Hash-based ROM Lookup

**Endpoint**: `GET /api/roms/by-hash`

**Authentication**: Required

**Required Scope**: `roms.read`

**Query Parameters** (at least one required):
- `crc_hash` (optional): CRC32 hash (hex string)
- `md5_hash` (optional): MD5 hash (hex string)
- `sha1_hash` (optional): SHA1 hash (hex string)
- `ra_hash` (optional): RetroAchievements hash

**Example Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  "http://your-instance:3000/api/roms/by-hash?sha1_hash=a1b2c3d4...&md5_hash=e5f6g7h8..."
```

**Success Response** (200 OK):
```json
{
  "id": 123,
  "name": "Super Mario Advance",
  "platform_id": 1,
  "platform_slug": "gba",
  "file_name": "Super Mario Advance.zip",
  "file_size": 1048576,
  "file_extension": "zip",
  "crc_hash": "A1B2C3D4",
  "md5_hash": "e5f6g7h8i9j0...",
  "sha1_hash": "a1b2c3d4e5f6...",
  "ra_hash": null,
  "igdb_id": 12345,
  "created_at": "2025-01-15T10:30:00Z",
  "updated_at": "2025-01-15T10:30:00Z"
}
```

**Not Found Response** (404 Not Found):
```json
{
  "detail": "No ROM or file found with given hash values"
}
```

**Bad Request Response** (400 Bad Request):
```json
{
  "detail": "At least one metadata hash value must be provided"
}
```

**Implementation Notes**:
- Send all available hashes (`crc32`, `md5`, `sha1`) for best matching
- `ra_hash` (RetroAchievements) is optional but can improve matching
- A 404 response means the ROM is not in the database → safe to upload
- A 200 response means the ROM already exists → should be skipped

---

### 3. ROM Upload

**Endpoint**: `POST /api/roms`

**Authentication**: Required

**Required Scope**: `roms.write`

**Headers**:
- `X-Upload-Platform` (required): Numeric platform ID
- `X-Upload-Filename` (required): The filename being uploaded
- `Content-Type`: `multipart/form-data` (set automatically by HTTP client)
- `Authorization`: `Bearer <access_token>`

**Request Body** (multipart/form-data):
- Form field name must match the filename specified in `X-Upload-Filename` header
- File content as binary

**Example cURL**:
```bash
curl -X POST \
  -H "Authorization: Bearer <token>" \
  -H "X-Upload-Platform: 1" \
  -H "X-Upload-Filename: game.gba" \
  -F "game.gba=@/path/to/game.gba" \
  http://your-instance:3000/api/roms
```

**Success Response** (201 Created):
- Empty response body
- HTTP status 201 indicates successful upload

**Error Responses**:

**400 Bad Request** - Missing headers:
```json
{
  "detail": "No platform ID or filename provided"
}
```

**400 Bad Request** - Platform not found:
```json
{
  "detail": "Platform not found"
}
```

**400 Bad Request** - File already exists:
```json
{
  "detail": "File {filename} already exists"
}
```

**500 Internal Server Error**:
```json
{
  "detail": "There was an error uploading the file(s)"
}
```

**Implementation Notes**:
- The multipart form field key MUST match the `X-Upload-Filename` header value
- Upload uses streaming to support large files
- If client disconnects during upload, partial files are cleaned up
- RomM will automatically scan and match the uploaded ROM

---

## Error Handling

### HTTP Status Codes

| Status | Meaning | Action |
|--------|---------|--------|
| 200 | Success | Process response |
| 201 | Created | Upload successful |
| 400 | Bad Request | Check request parameters |
| 401 | Unauthorized | Re-authenticate (token expired/invalid) |
| 403 | Forbidden | Insufficient scope or user disabled |
| 404 | Not Found | ROM not found (safe to upload) |
| 500 | Server Error | Retry or check server logs |

### Authentication Errors

**401 Unauthorized**:
- Token expired → use refresh token to get new access token
- Invalid token → re-authenticate with username/password
- Missing token → include Authorization header

**403 Forbidden**:
- User account disabled
- Insufficient scope (e.g., trying to upload with only `roms.read`)

### Retry Strategy

Per the implementation plan, retry on:
- Network/transport errors
- HTTP status: `408`, `429`, `500`, `502`, `503`, `504`
- Do NOT retry on other 4xx errors (except 408/429)
- 401 is handled by auth refresh flow, not generic retry

**Backoff**:
- Exponential: `500ms * 2^attempt`
- Cap: `5000ms`
- Add small jitter to prevent thundering herd

---

## Implementation Requirements

### Required OAuth Scopes

For full romm-uploader functionality:
```
roms.read roms.write platforms.read
```

### Required Hashes

For lookup (`GET /api/roms/by-hash`):
- Always compute: `crc32`, `md5`, `sha1`
- Optional: `ra_hash` (RetroAchievements)

### Hash Algorithm Details

**CRC32**:
- 8-character hex string (uppercase or lowercase)
- Example: `A1B2C3D4`

**MD5**:
- 32-character hex string
- Example: `d41d8cd98f00b204e9800998ecf8427e`

**SHA1**:
- 40-character hex string
- Example: `da39a3ee5e6b4b0d3255bfef95601890afd80709`

**RetroAchievements (ra_hash)**:
- Variable length (specific to RA hashing algorithm)
- Used for RetroAchievements integration

---

## OpenAPI Specification

RomM auto-generates OpenAPI docs at:
- Swagger UI: `http://your-instance:3000/api/docs`
- ReDoc: `http://your-instance:3000/api/redoc`
- Raw JSON: `http://your-instance:3000/openapi.json`

These interactive docs can be used to explore all endpoints and test requests.

---

## Version Caveats

### As of RomM v4.5.0

1. **OAuth2 Grant Types**:
   - Only `password` grant type is fully supported
   - `refresh_token` grant type is supported for token refresh
   - `client_credentials` is NOT yet supported

2. **Upload Behavior**:
   - RomM automatically scans uploaded files after upload
   - Duplicate file detection is based on filesystem path, not hash
   - If same file is uploaded twice, second upload returns 400

3. **Hash Matching**:
   - RomM v4.0+ introduced hash-based metadata matching via Hasheous/Playmatch
   - Hashes are computed during the scan process after upload
   - Pre-upload hash lookup helps avoid duplicates

4. **Token Expiry**:
   - Access tokens expire after 30 minutes
   - Refresh tokens expire after 7 days
   - No sliding window - tokens have fixed expiration

---

## Testing Checklist

Before implementing each phase:

- [ ] `POST /api/token` returns valid access_token and refresh_token
- [ ] `GET /api/platforms` returns platform list with id, slug, name
- [ ] `GET /api/roms/by-hash` returns 404 for unknown hashes
- [ ] `GET /api/roms/by-hash` returns ROM data for known hashes
- [ ] `POST /api/roms` uploads file successfully
- [ ] `POST /api/roms` returns 400 for duplicate files
- [ ] Token refresh with `grant_type=refresh_token` works
- [ ] 401 errors trigger re-authentication flow

---

## References

1. [RomM API Reference](https://docs.romm.app/4.5.0/API-and-Development/API-Reference/)
2. [RomM Authentication](https://docs.romm.app/4.5.0/Getting-Started/Authentication/)
3. [GitHub: rommapp/romm](https://github.com/rommapp/romm)
4. [OpenAPI Specification](https://spec.openapis.org/)
