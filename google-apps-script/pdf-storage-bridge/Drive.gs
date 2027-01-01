const FIELDS_ =
  'id,name,mimeType,parents,trashed,shared,ownedByMe,driveId,capabilities(canAddChildren),appProperties,size,sha256Checksum';
function privateItem_(file, id, parent) {
  require_(
    file.id === id &&
      file.ownedByMe === true &&
      file.shared === false &&
      file.trashed === false &&
      !file.driveId &&
      file.parents &&
      file.parents.length === 1 &&
      file.parents[0] === parent,
  );
}
function checkRoot_(c) {
  const folder = Drive.Files.get(c.root, { fields: FIELDS_ });
  const home = Drive.Files.get('root', { fields: 'id' });
  privateItem_(folder, c.root, home.id);
  require_(
    folder.name === 'CyRA_CTF_2027' &&
      folder.mimeType === 'application/vnd.google-apps.folder' &&
      folder.capabilities.canAddChildren === true,
  );
}
function metadata_(id) {
  try {
    return Drive.Files.get(id, { fields: FIELDS_ });
  } catch (error) {
    // Only a specific missing file can lead to create, always with the SAME ID.
    if (error && (error.code === 404 || /File not found:/.test(String(error.message)))) return null;
    throw error;
  }
}
function routePdf_(r, c) {
  const p = r.payload;
  checkRoot_(c);
  if (r.operation === 'pdfHealth')
    return {
      service: 'CyRA_Storage_Bridge',
      revision: 'pdf-1',
      operations: PDF_ACTIONS_,
      limitExclusive: 3000000,
      rootHash: hashText_(c.root),
      urlHash: hashText_(c.url),
      adminProof: mac_('pdf-health.' + p.challenge, c.admin),
    };
  if (r.operation === 'provisionPdfIds') {
    const started = Date.now();
    const ids = Drive.Files.generateIds({ count: p.count, space: 'drive', type: 'files' }).ids;
    require_(ids.length === p.count && ids.every(id_) && new Set(ids).size === ids.length);
    return { root: c.root, ids, generateMs: Date.now() - started };
  }
  if (r.operation === 'reservePdfId') {
    const started = Date.now();
    const fileId = Drive.Files.generateIds({ count: 1, space: 'drive', type: 'files' }).ids[0];
    require_(id_(fileId));
    return { root: c.root, fileId, generateMs: Date.now() - started };
  }
  const team =
    p.teamName
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'Team';
  const name = team + '-' + p.registrationReference + '.pdf';
  const fingerprint = hashText_(
    canonical_(['team-pdf', p.teamId, p.registrationReference, p.sha256]),
  );
  let bytes;
  const bound = r.operation === 'writeBoundPdf';
  if (r.operation === 'writePdf' || bound) {
    bytes = Utilities.base64Decode(p.base64Content);
    require_(
      bytes.length < 3000000 &&
        String.fromCharCode.apply(null, bytes.slice(0, 5)) === '%PDF-' &&
        Utilities.base64Encode(bytes) === p.base64Content &&
        hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)) === p.sha256,
    );
  }
  // Only a pre-bound, generated ID can use create-first. Drive rejects reuse.
  let file = bound ? null : metadata_(p.fileId);
  let createMs;
  if (!file && r.operation === 'inspectPdf')
    return { root: c.root, fileId: p.fileId, found: false };
  if (!file && bytes) {
    const resource = {
      id: p.fileId,
      name,
      mimeType: 'application/pdf',
      parents: [c.root],
      appProperties: { cyraPdf: fingerprint },
    };
    try {
      const blob = Utilities.newBlob(bytes, resource.mimeType, name);
      const started = Date.now();
      file = Drive.Files.create(resource, blob, {
        fields: FIELDS_,
      });
      createMs = Date.now() - started;
    } catch (_) {
      file = metadata_(p.fileId);
    }
  }
  require_(file);
  privateItem_(file, p.fileId, c.root);
  const size = Number(file.size);
  require_(
    file.name === name &&
      file.mimeType === 'application/pdf' &&
      file.appProperties.cyraPdf === fingerprint &&
      file.sha256Checksum === p.sha256 &&
      Number.isSafeInteger(size) &&
      size > 0 &&
      size < 3000000 &&
      (!bytes || size === bytes.length),
  );
  const result = { root: c.root, fileId: file.id, found: true, sha256: p.sha256, size };
  if (createMs !== undefined) result.createMs = createMs;
  if (bound) {
    result.pages = p.pages;
    result.revision = 'pdf-bound-1';
    result.adminProof = mac_('pdf-bound.' + p.challenge, c.admin);
  }
  if (r.operation === 'readTeamPdf') {
    const content = DriveApp.getFileById(file.id).getBlob().getBytes();
    require_(
      content.length === size &&
        hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, content)) === p.sha256,
    );
    result.base64Content = Utilities.base64Encode(content);
  }
  return result;
}
