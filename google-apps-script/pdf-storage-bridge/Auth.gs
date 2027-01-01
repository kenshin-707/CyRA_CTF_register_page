function hex_(bytes) {
  return bytes.map((b) => (b & 255).toString(16).padStart(2, '0')).join('');
}

function hashText_(text) {
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

function canonical_(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical_).join(',') + ']';
  return (
    '{' +
    Object.keys(value)
      .sort()
      .map((key) => JSON.stringify(key) + ':' + canonical_(value[key]))
      .join(',') +
    '}'
  );
}

function mac_(message, key) {
  return hex_(Utilities.computeHmacSha256Signature(message, key, Utilities.Charset.UTF_8));
}
function authenticate_(r, c, key) {
  const skew = 120000;
  require_(Math.abs(Date.now() - r.timestamp) <= skew);
  const expected = mac_(
    [2, r.timestamp, r.requestId, r.operation, r.nonce, hashText_(canonical_(r.payload))].join('.'),
    key,
  );
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= expected.charCodeAt(i) ^ r.signature.charCodeAt(i);
  require_(diff === 0);
  // Serialize only the replay check and insert, never a Drive operation.
  const lock = LockService.getScriptLock();
  require_(lock.tryLock(5000));
  try {
    const state = c.props.getProperties(),
      now = Date.now();
    const nonce = 'pdf.n.' + r.nonce,
      request = 'pdf.r.' + r.requestId;
    require_(Math.abs(now - r.timestamp) <= skew);
    for (const k of [nonce, request]) require_(state[k] === undefined || Number(state[k]) < now);
    const entries = Object.keys(state).filter((k) => k.startsWith('pdf.'));
    const stale = entries.filter((k) => Number(state[k]) < now).slice(0, 8);
    stale.forEach((k) => c.props.deleteProperty(k));
    require_(entries.length - stale.length <= 3998);
    const expiry = String(r.timestamp + skew);
    c.props.setProperties({ [nonce]: expiry, [request]: expiry });
  } finally {
    lock.releaseLock();
  }
}
