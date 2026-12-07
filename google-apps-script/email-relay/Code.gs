/**
 * CyRA CTF 1.0 — Dedicated Gmail Apps Script Relay (deploy under contact.cyra.ctf@gmail.com)
 *
 * Script Properties required:
 *   - APPS_SCRIPT_SHARED_SECRET : Same 24+ char secret configured in backend env
 *
 * Keeps Drive storage untouched on your Drive Google account while sending all
 * confirmation & credential emails directly from contact.cyra.ctf@gmail.com.
 */

var ALLOWED_OPERATIONS = {
  healthCheck: true,
  sendEmail: true,
};

var REPLAY_WINDOW_SECONDS = 300;
var IDEMPOTENCY_TTL_SECONDS = 21600; // 6 hours

function jsonResponse_(statusCode, body) {
  var payload = Object.assign({ statusCode: statusCode }, body);
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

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

  var props = PropertiesService.getScriptProperties();
  var sharedSecret = String(props.getProperty('APPS_SCRIPT_SHARED_SECRET') || '').trim();
  if (!sharedSecret || sharedSecret.length < 24) {
    throw new Error('Unauthorized: APPS_SCRIPT_SHARED_SECRET is not configured');
  }

  var timestamp = Number(envelope.timestamp);
  var requestId = String(envelope.requestId || '').trim();
  var payloadHash = String(envelope.payloadHash || '').trim().toLowerCase();
  var signature = String(envelope.signature || '').trim().toLowerCase();
  var payload = envelope.payload || {};

  if (!timestamp || !requestId || requestId.length < 8 || !payloadHash || !signature) {
    throw new Error('Unauthorized: missing signed authentication headers');
  }

  if (Math.abs(Date.now() - timestamp) > REPLAY_WINDOW_SECONDS * 1000) {
    throw new Error('Unauthorized: request timestamp outside replay window');
  }

  var cache = CacheService.getScriptCache();
  var replayKey = 'cyra_mail_nonce_' + requestId;
  if (cache.get(replayKey)) {
    throw new Error('Unauthorized: duplicate requestId (replay blocked)');
  }
  cache.put(replayKey, '1', REPLAY_WINDOW_SECONDS);

  var expectedPayloadHash = sha256Hex_(canonicalJsonStringify_(payload));
  if (!constantTimeEqualHex_(payloadHash, expectedPayloadHash)) {
    throw new Error('Unauthorized: payload integrity digest mismatch');
  }

  var signingString = timestamp + '.' + requestId + '.' + operation + '.' + payloadHash;
  var expectedSig = hmacSha256Hex_(signingString, sharedSecret);
  if (!constantTimeEqualHex_(signature, expectedSig)) {
    throw new Error('Unauthorized: HMAC signature verification failed');
  }

  return {
    operation: operation,
    requestId: requestId,
    payload: payload,
  };
}

function handleSendEmail_(payload, requestId) {
  var to = String(payload.to || '').trim();
  var subject = String(payload.subject || '').trim();
  var text = String(payload.text || '');
  var html = String(payload.html || '');
  var replyTo = String(payload.replyTo || '').trim();
  var senderName = String(payload.senderName || 'CyRA CTF 1.0').trim();
  var idempotencyKey = String(payload.idempotencyKey || '').trim();

  if (!to || !subject || (!text && !html)) {
    throw new Error('BadRequest: to, subject, and text/html are required');
  }

  var cache = CacheService.getScriptCache();
  if (idempotencyKey) {
    var existing = cache.get('cyra_sent_' + idempotencyKey);
    if (existing) {
      return {
        sent: true,
        deduplicated: true,
        messageId: existing,
        remainingDailyQuota: MailApp.getRemainingDailyQuota(),
      };
    }
  }

  var remaining = MailApp.getRemainingDailyQuota();
  if (remaining <= 0) {
    throw new Error('RateLimit: Apps Script daily email quota exhausted');
  }

  var options = {
    name: senderName,
    htmlBody: html || undefined,
  };
  if (replyTo) {
    options.replyTo = replyTo;
  }

  MailApp.sendEmail(to, subject, text || 'Please view this email in HTML format.', options);

  var messageId = 'gas-' + requestId;
  if (idempotencyKey) {
    cache.put('cyra_sent_' + idempotencyKey, messageId, IDEMPOTENCY_TTL_SECONDS);
  }

  return {
    sent: true,
    deduplicated: false,
    messageId: messageId,
    remainingDailyQuota: MailApp.getRemainingDailyQuota(),
  };
}

function doGet() {
  return jsonResponse_(401, {
    ok: false,
    error: 'Unauthorized: authenticated signed POST requests required.',
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_(400, { ok: false, error: 'BadRequest: empty POST body' });
    }

    var envelope;
    try {
      envelope = JSON.parse(e.postData.contents);
    } catch (_err) {
      return jsonResponse_(400, { ok: false, error: 'BadRequest: invalid JSON payload' });
    }

    var auth = authenticateSignedRequest_(envelope);
    var data;

    if (auth.operation === 'healthCheck') {
      data = {
        status: 'healthy',
        service: 'cyra-ctf-apps-script-email-relay',
        remainingDailyQuota: MailApp.getRemainingDailyQuota(),
        timestamp: new Date().toISOString(),
      };
    } else if (auth.operation === 'sendEmail') {
      data = handleSendEmail_(auth.payload, auth.requestId);
    } else {
      return jsonResponse_(400, { ok: false, error: 'Unsupported operation' });
    }

    return jsonResponse_(200, {
      ok: true,
      requestId: auth.requestId,
      operation: auth.operation,
      data: data,
    });
  } catch (err) {
    var message = err && err.message ? String(err.message) : 'Internal Apps Script error';
    var code = 500;
    if (message.indexOf('Unauthorized:') === 0) code = 401;
    else if (message.indexOf('BadRequest:') === 0) code = 400;
    else if (message.indexOf('RateLimit:') === 0) code = 429;

    return jsonResponse_(code, {
      ok: false,
      error: message,
    });
  }
}
