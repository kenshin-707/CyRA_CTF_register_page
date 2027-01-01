// Dedicated team confirmations only. See EMAIL_RELAY_SETUP_GUIDE.md.
var REPLAY_WINDOW_SECONDS = 300;
function jsonResponse_(statusCode, body) {
  var payload = Object.assign({ statusCode: statusCode }, body);
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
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
    Utilities.Charset.UTF_8,
  );
  return bytesToHex_(digest);
}

function hmacSha256Hex_(message, secret) {
  var sigBytes = Utilities.computeHmacSha256Signature(message, secret, Utilities.Charset.UTF_8);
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

function requireMail_(ok) {
  if (!ok) throw Error('Rejected');
}

function authenticateSignedRequest_(e, props) {
  const secret = props.getProperty('EMAIL_APPS_SCRIPT_SHARED_SECRET');
  requireMail_(
    /^[a-f0-9]{64}$/.test(secret) &&
      ['healthCheck', 'sendEmail'].includes(e.operation) &&
      /^[a-f0-9-]{36}$/.test(e.requestId) &&
      Number.isSafeInteger(e.timestamp) &&
      Math.abs(Date.now() - e.timestamp) <= REPLAY_WINDOW_SECONDS * 1000,
  );
  const digest = sha256Hex_(canonicalJsonStringify_(e.payload));
  const signed = [e.timestamp, e.requestId, e.operation, digest].join('.');
  requireMail_(
    e.payloadHash === digest && constantTimeEqualHex_(e.signature, hmacSha256Hex_(signed, secret)),
  );
  return secret;
}

// Minute buckets cover both clock skew directions. Never record unauthenticated IDs.
function remember_(props, e) {
  const minute = Math.floor(Date.now() / 60000);
  const slot = 'nonce_' + (minute % 12);
  let current = [];
  for (let i = 0; i < 12; i++) {
    const bucket = JSON.parse(props.getProperty('nonce_' + i) || '[0,[]]');
    requireMail_(!bucket[1].includes(e.requestId));
    if (bucket[0] === minute) current = bucket[1];
  }
  requireMail_(current.length < 150);
  current.push(e.requestId);
  props.setProperty(slot, JSON.stringify([minute, current]));
}

function handleMail_(props, e) {
  const p = e.payload;
  requireMail_(Number.isInteger(p.limit) && p.limit >= 1 && p.limit <= 95);
  const now = Date.now();
  const slots = JSON.parse(props.getProperty('rolling') || '[]').filter((t) => t > now - 86400000);
  const remaining = Math.max(0, Math.min(p.limit - slots.length, MailApp.getRemainingDailyQuota()));
  const key = 'delivery_' + p.key;
  if (p.key !== undefined) requireMail_(/^[a-f0-9]{64}$/.test(p.key));
  const state = p.key && props.getProperty(key);
  if (state) return { status: state === 'sent' ? 'sent' : 'uncertain', remaining };
  if (e.operation === 'healthCheck') return { status: p.key ? 'unknown' : 'healthy', remaining };
  requireMail_(
    p.key &&
      typeof p.to === 'string' &&
      /^[^\s,@;<>]+@[^\s,@;<>]+$/.test(p.to) &&
      p.subject === 'CyRA registration confirmed' &&
      typeof p.text === 'string' &&
      p.text.length > 0 &&
      typeof p.html === 'string' &&
      p.html.length > 0,
  );
  if (!remaining) return { status: 'deferred', remaining: 0 };
  // Reserve before entering MailApp. An ambiguous call cannot safely be repeated.
  slots.push(now);
  props.setProperty('rolling', JSON.stringify(slots));
  props.setProperty(key, 'uncertain');
  try {
    MailApp.sendEmail(p.to, p.subject, p.text, { name: 'CyRA CTF', htmlBody: p.html });
    props.setProperty(key, 'sent');
    return { status: 'sent', remaining: remaining - 1 };
  } catch (_) {
    return { status: 'uncertain', remaining: remaining - 1 };
  }
}

function doPost(event) {
  try {
    const e = JSON.parse(event.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const secret = authenticateSignedRequest_(e, props);
    requireMail_(Session.getEffectiveUser().getEmail() === 'contact.cyra.ctf@gmail.com');
    const lock = LockService.getScriptLock();
    let data;
    if (!lock.tryLock(4000)) data = { status: 'busy', remaining: 0 };
    else {
      try {
        remember_(props, e);
        data = handleMail_(props, e);
      } finally {
        lock.releaseLock();
      }
    }
    const result = { requestId: e.requestId, operation: e.operation, data };
    const proof = hmacSha256Hex_(
      'mail.v1.' + e.signature + '.' + sha256Hex_(canonicalJsonStringify_(result)),
      secret,
    );
    return jsonResponse_(200, Object.assign(result, { proof }));
  } catch (_) {
    return jsonResponse_(403, { ok: false });
  }
}

// Optional installed time trigger. No automatic trigger creation or redirects.
function processConfirmations() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('EMAIL_WORKER_URL');
  const token = props.getProperty('QUEUE_WORKER_SECRET');
  requireMail_(
    /^https:\/\/[a-z0-9.-]+\/api\/emails\/tick$/.test(url) &&
      /^[a-f0-9]{64}$/.test(token) &&
      token !== props.getProperty('EMAIL_APPS_SCRIPT_SHARED_SECRET'),
  );
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true,
    followRedirects: false,
  });
  requireMail_(res.getResponseCode() === 200);
}
