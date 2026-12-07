/**
 * CyRA CTF 1.0 — Server-to-Server Authentication & Replay Protection
 *
 * Every request sent by the Vercel backend must include:
 *   - operation   : Allowed action name
 *   - timestamp   : Unix epoch milliseconds
 *   - requestId   : Unique UUID per HTTP attempt (for replay prevention)
 *   - payloadHash : Lowercase hex SHA-256 of canonical JSON payload
 *   - signature   : Lowercase hex HMAC-SHA256 over:
 *                   `${timestamp}.${requestId}.${operation}.${payloadHash}`
 *   - payload     : Operation-specific parameters object
 */

var ALLOWED_OPERATIONS = {
  healthCheck: true,
  createTeamFolder: true,
  createParticipantFolder: true,
  uploadParticipantID: true,
  uploadPaymentProof: true,
  uploadAdditionalDocument: true,
  getDocumentMetadata: true,
  getDocument: true,
  replaceDocument: true,
  deleteDocuments: true,
};

function bytesToHex_(bytes) {
  var hex = [];
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) b += 256;
    var str = b.toString(16);
    hex.push(str.length === 1 ? '0' + str : str);
  }
  return hex.join('');
}

function sha256Hex_(input) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(digest);
}

function hmacSha256Hex_(message, secret) {
  var sigBytes = Utilities.computeHmacSha256Signature(
    message,
    secret,
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(sigBytes);
}

function canonicalJsonStringify_(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    var arrParts = [];
    for (var i = 0; i < value.length; i++) {
      arrParts.push(canonicalJsonStringify_(value[i]));
    }
    return '[' + arrParts.join(',') + ']';
  }
  var keys = Object.keys(value).sort();
  var objParts = [];
  for (var j = 0; j < keys.length; j++) {
    var k = keys[j];
    if (typeof value[k] === 'undefined') continue;
    objParts.push(JSON.stringify(k) + ':' + canonicalJsonStringify_(value[k]));
  }
  return '{' + objParts.join(',') + '}';
}

function constantTimeEqualHex_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  var left = a.toLowerCase();
  var right = b.toLowerCase();
  if (left.length !== right.length || left.length === 0) return false;
  var diff = 0;
  for (var i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function authenticateSignedRequest_(envelope) {
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Unauthorized: malformed request envelope');
  }

  var operation = String(envelope.operation || '').trim();
  if (!ALLOWED_OPERATIONS[operation]) {
    throw new Error('BadRequest: unsupported operation "' + operation + '"');
  }

  var timestamp = Number(envelope.timestamp);
  var requestId = String(envelope.requestId || '').trim();
  var payloadHash = String(envelope.payloadHash || '').trim().toLowerCase();
  var signature = String(envelope.signature || '').trim().toLowerCase();

  if (!timestamp || isNaN(timestamp) || !requestId || requestId.length < 8 || !payloadHash || !signature) {
    throw new Error('Unauthorized: missing required authentication fields');
  }

  var cfg = getAppsScriptConfig_();

  // 1. Validate request freshness (reject expired or far-future timestamps)
  var nowMs = Date.now();
  var ageSeconds = (nowMs - timestamp) / 1000;
  if (ageSeconds > cfg.replayWindowSeconds) {
    throw new Error('Unauthorized: expired request timestamp');
  }
  if (ageSeconds < -cfg.futureClockSkewSeconds) {
    throw new Error('Unauthorized: invalid future request timestamp');
  }

  // 2. Validate payload integrity against canonical JSON representation
  var serializedPayload = canonicalJsonStringify_(envelope.payload || {});
  var computedPayloadHash = sha256Hex_(serializedPayload);
  if (!constantTimeEqualHex_(computedPayloadHash, payloadHash)) {
    throw new Error('Unauthorized: payload integrity digest mismatch');
  }

  // 3. Validate HMAC-SHA256 signature
  var signingString = [String(timestamp), requestId, operation, payloadHash].join('.');
  var expectedSignature = hmacSha256Hex_(signingString, cfg.sharedSecret);
  if (!constantTimeEqualHex_(expectedSignature, signature)) {
    throw new Error('Unauthorized: invalid request signature');
  }

  // 4. Bounded replay protection using ScriptCache (reject duplicate requestId)
  var cache = CacheService.getScriptCache();
  var cacheKey = 'cyra_replay_' + requestId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (cache.get(cacheKey)) {
      throw new Error('Unauthorized: duplicate requestId rejected (replay protection)');
    }
    cache.put(cacheKey, '1', cfg.replayCacheTtlSeconds);
  } finally {
    lock.releaseLock();
  }

  return {
    operation: operation,
    requestId: requestId,
    payload: envelope.payload || {},
    config: cfg,
  };
}
