// CyRA_Storage_Bridge, PDF-only protocol. Only doPost is public.
const PDF_ACTIONS_ = ['pdfHealth', 'reservePdfId', 'writePdf', 'inspectPdf', 'readTeamPdf'];
const HEX_ = /^[a-f0-9]{64}$/;
const UUID_ = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function require_(ok) {
  if (!ok) throw new Error('Rejected');
}
function id_(s) {
  return typeof s === 'string' && /^[A-Za-z0-9_-]{10,128}$/.test(s);
}
function exact_(obj, keys) {
  require_(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length &&
      keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k)),
  );
}
function config_() {
  const props = PropertiesService.getScriptProperties();
  const s = props.getProperties();
  const root = s.GOOGLE_DRIVE_ROOT_FOLDER_ID;
  const url = s.STORAGE_BRIDGE_URL;
  const upload = s.STORAGE_UPLOAD_HMAC_SECRET,
    admin = s.STORAGE_ADMIN_HMAC_SECRET;
  require_(
    id_(root) &&
      /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{10,200}\/exec$/.test(url) &&
      HEX_.test(upload) &&
      HEX_.test(admin) &&
      upload !== admin,
  );
  return { root, url, upload, admin, props };
}
function validate_(r, c) {
  exact_(r, ['version', 'operation', 'requestId', 'timestamp', 'nonce', 'payload', 'signature']);
  require_(
    r.version === 2 &&
      (PDF_ACTIONS_.includes(r.operation) ||
        ['provisionPdfIds', 'writeBoundPdf'].includes(r.operation)) &&
      typeof r.requestId === 'string' &&
      UUID_.test(r.requestId) &&
      Number.isSafeInteger(r.timestamp) &&
      typeof r.nonce === 'string' &&
      /^[a-f0-9]{32}$/.test(r.nonce) &&
      typeof r.signature === 'string' &&
      HEX_.test(r.signature),
  );
  const p = r.payload;
  if (r.operation === 'pdfHealth') {
    exact_(p, ['challenge']);
    require_(typeof p.challenge === 'string' && HEX_.test(p.challenge));
    return;
  }
  if (r.operation === 'provisionPdfIds') {
    exact_(p, ['root', 'count', 'urlHash']);
    require_(
      p.root === c.root &&
        p.urlHash === hashText_(c.url) &&
        Number.isInteger(p.count) &&
        p.count >= 1 &&
        p.count <= 100,
    );
    return;
  }
  if (r.operation === 'reservePdfId') {
    exact_(p, ['root']);
    require_(p.root === c.root);
    return;
  }
  const keys = ['root', 'fileId', 'teamId', 'registrationReference', 'teamName', 'sha256'];
  if (r.operation === 'writeBoundPdf') {
    keys.push('pages', 'urlHash', 'challenge');
    require_(
      Number.isInteger(p.pages) &&
        p.pages >= 1 &&
        p.pages <= 4 &&
        p.urlHash === hashText_(c.url) &&
        typeof p.challenge === 'string' &&
        HEX_.test(p.challenge),
    );
  }
  if (r.operation === 'writePdf' || r.operation === 'writeBoundPdf') {
    keys.push('base64Content');
    require_(typeof p.base64Content === 'string' && p.base64Content.length <= 4000000);
  }
  exact_(p, keys);
  require_(
    p.root === c.root &&
      id_(p.fileId) &&
      typeof p.teamId === 'string' &&
      UUID_.test(p.teamId) &&
      typeof p.registrationReference === 'string' &&
      /^CYRA-2027-[0-9A-F]{6}$/.test(p.registrationReference) &&
      typeof p.teamName === 'string' &&
      p.teamName.length >= 2 &&
      p.teamName.length <= 120 &&
      typeof p.sha256 === 'string' &&
      HEX_.test(p.sha256),
  );
}
function doPost(e) {
  let result;
  try {
    const post = e.postData,
      limit = 4020000;
    require_(
      post &&
        /^application\/json(?:\s*;|$)/i.test(post.type) &&
        typeof post.contents === 'string' &&
        post.contents.length <= limit &&
        !(post.length > limit || e.contentLength > limit),
    );
    const c = config_(),
      r = JSON.parse(post.contents);
    validate_(r, c);
    const key = ['readTeamPdf', 'provisionPdfIds'].includes(r.operation) ? c.admin : c.upload;
    authenticate_(r, c, key);
    const data = routePdf_(r, c);
    result = { ok: true, requestId: r.requestId, correlationId: Utilities.getUuid(), data };
    result.proof = mac_('response.' + r.signature + '.' + hashText_(canonical_(result)), key);
  } catch (_) {
    // Never leak keys, contents, provider exceptions or object identifiers.
    result = { ok: false, error: 'Rejected' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
