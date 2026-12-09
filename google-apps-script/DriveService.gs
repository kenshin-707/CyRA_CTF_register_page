/**
 * CyRA CTF 1.0 — Google Drive Storage Service (Apps Script Layer)
 *
 * Simplified flat team-folder hierarchy:
 *   CyRA_CTF_2027/
 *     <TEAM_NAME>_<REG_REF>/
 *       <player-name>-id.<ext>
 *       payment-id.<ext>
 *     Archived_Documents/   (only created when an admin replaces an existing file)
 *
 * Security:
 * - No application-level file encryption; relies on private Google Drive access.
 * - All folders & uploaded files are set strictly PRIVATE (DriveApp.Access.PRIVATE).
 * - Never generates or returns public Drive sharing links.
 */

var ALLOWED_MIME_TYPES_BY_DOC = {
  college_id: {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  },
  payment_proof: {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  },
  additional_document: {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  },
};

function sanitizeSafeSegment_(value, fallback) {
  var cleaned = String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

function sanitizeSlugSegment_(value, fallback) {
  var cleaned = String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function resolvePreferredExtension_(originalFileName, mimeType, defaultExt) {
  var match = String(originalFileName || '')
    .toLowerCase()
    .match(/\.([a-z0-9]{2,5})$/);
  var rawExt = match ? match[1] : '';
  if (mimeType === 'image/jpeg' && (rawExt === 'jpg' || rawExt === 'jpeg')) {
    return rawExt;
  }
  if (mimeType === 'image/png' && rawExt === 'png') return 'png';
  if (mimeType === 'image/webp' && rawExt === 'webp') return 'webp';
  if (mimeType === 'application/pdf' && rawExt === 'pdf') return 'pdf';
  return defaultExt;
}

function resolveUniqueFileName_(folder, baseName, ext) {
  var candidate = baseName + '.' + ext;
  if (!folder.getFilesByName(candidate).hasNext()) {
    return candidate;
  }
  for (var n = 2; n <= 99; n++) {
    var nextCandidate = baseName + '-' + n + '.' + ext;
    if (!folder.getFilesByName(nextCandidate).hasNext()) {
      return nextCandidate;
    }
  }
  return baseName + '-' + Date.now() + '.' + ext;
}

function buildTeamFolderName_(teamId, registrationReference, teamName) {
  var safeTeam = teamName ? sanitizeSafeSegment_(teamName, '') : '';
  var safeRef = registrationReference ? sanitizeSafeSegment_(registrationReference, '') : '';
  var safeId = sanitizeSafeSegment_(teamId, 'TEAM').slice(0, 8);
  if (safeTeam && safeRef) return safeTeam + '_' + safeRef;
  if (safeRef) return safeRef + '_' + safeId;
  if (safeTeam) return safeTeam + '_' + safeId;
  return 'TEAM_' + safeId;
}

function getOrCreateRootFolder_(cfg) {
  var props = PropertiesService.getScriptProperties();
  if (cfg.rootFolderId) {
    try {
      var byId = DriveApp.getFolderById(cfg.rootFolderId);
      byId.getName();
      return byId;
    } catch (err) {
      throw new Error('Configured GOOGLE_DRIVE_ROOT_FOLDER_ID is inaccessible: ' + err.message);
    }
  }

  var existing = DriveApp.getFoldersByName(CYRA_CONFIG_DEFAULTS.ROOT_FOLDER_NAME);
  var folder = existing.hasNext()
    ? existing.next()
    : DriveApp.createFolder(CYRA_CONFIG_DEFAULTS.ROOT_FOLDER_NAME);

  folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  props.setProperty('GOOGLE_DRIVE_ROOT_FOLDER_ID', folder.getId());
  return folder;
}

function findOrCreateSubFolder_(parentFolder, name) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var iter = parentFolder.getFoldersByName(name);
    while (iter.hasNext()) {
      var found = iter.next();
      if (!found.isTrashed()) {
        return found;
      }
    }
    var created = parentFolder.createFolder(name);
    created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    return created;
  } finally {
    lock.releaseLock();
  }
}

function resolveTeamFolder_(payload, cfg) {
  var root = getOrCreateRootFolder_(cfg);
  var existingFolderId = String(payload.driveFolderId || '').trim();
  if (existingFolderId) {
    try {
      var byId = DriveApp.getFolderById(existingFolderId);
      if (!byId.isTrashed()) {
        return { root: root, teamFolder: byId, teamFolderName: byId.getName() };
      }
    } catch (_err) {
      // Fallback to find-or-create by deterministic team folder name
    }
  }

  var teamFolderName = buildTeamFolderName_(
    payload.teamId,
    payload.registrationReference,
    payload.teamName
  );
  var teamFolder = findOrCreateSubFolder_(root, teamFolderName);
  return { root: root, teamFolder: teamFolder, teamFolderName: teamFolderName };
}

function validateFileSignature_(bytes, mimeType) {
  if (!bytes || bytes.length === 0) {
    throw new Error('BadRequest: empty file payload rejected');
  }

  var b0 = bytes[0] & 0xff;
  var b1 = bytes.length > 1 ? bytes[1] & 0xff : 0;
  var b2 = bytes.length > 2 ? bytes[2] & 0xff : 0;
  var b3 = bytes.length > 3 ? bytes[3] & 0xff : 0;

  if (mimeType === 'image/jpeg') {
    if (!(b0 === 0xff && b1 === 0xd8 && b2 === 0xff)) {
      throw new Error('BadRequest: invalid JPEG binary signature');
    }
    return;
  }

  if (mimeType === 'image/png') {
    if (!(b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47)) {
      throw new Error('BadRequest: invalid PNG binary signature');
    }
    return;
  }

  if (mimeType === 'image/webp') {
    if (bytes.length < 12) {
      throw new Error('BadRequest: malformed WebP payload');
    }
    var riff = String.fromCharCode(b0, b1, b2, b3);
    var webp = String.fromCharCode(
      bytes[8] & 0xff,
      bytes[9] & 0xff,
      bytes[10] & 0xff,
      bytes[11] & 0xff
    );
    if (riff !== 'RIFF' || webp !== 'WEBP') {
      throw new Error('BadRequest: invalid WebP binary signature');
    }
    return;
  }

  if (mimeType === 'application/pdf') {
    if (bytes.length < 5) {
      throw new Error('BadRequest: malformed PDF payload');
    }
    var pdfSig = String.fromCharCode(b0, b1, b2, b3, bytes[4] & 0xff);
    if (pdfSig !== '%PDF-') {
      throw new Error('BadRequest: invalid PDF binary signature');
    }
    return;
  }

  throw new Error('BadRequest: unsupported MIME type "' + mimeType + '"');
}

function decodeAndValidateUpload_(payload, expectedDocumentType, cfg) {
  var docType = String(payload.documentType || expectedDocumentType || '').trim();
  var mimeMap = ALLOWED_MIME_TYPES_BY_DOC[docType];
  if (!mimeMap) {
    throw new Error('BadRequest: invalid documentType "' + docType + '"');
  }

  var mimeType = String(payload.mimeType || '').trim().toLowerCase();
  var defaultExt = mimeMap[mimeType];
  if (!defaultExt) {
    throw new Error('BadRequest: MIME type "' + mimeType + '" not permitted for ' + docType);
  }

  var base64Content = String(payload.base64Content || '').trim();
  if (!base64Content) {
    throw new Error('BadRequest: missing base64Content');
  }

  var bytes = Utilities.base64Decode(base64Content);
  if (bytes.length === 0) {
    throw new Error('BadRequest: decoded file is empty');
  }
  if (bytes.length > cfg.maxFileSizeBytes) {
    throw new Error(
      'BadRequest: file size (' + bytes.length + ' bytes) exceeds limit (' + cfg.maxFileSizeBytes + ' bytes)'
    );
  }

  validateFileSignature_(bytes, mimeType);

  return {
    documentType: docType,
    mimeType: mimeType,
    extension: resolvePreferredExtension_(payload.originalFileName, mimeType, defaultExt),
    bytes: bytes,
  };
}

function findExistingByIdempotencyKey_(folder, idempotencyKey) {
  if (!idempotencyKey) return null;
  var marker = '[cyra-idem:' + idempotencyKey + ']';
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (f.isTrashed()) continue;
    var desc = f.getDescription() || '';
    if (desc.indexOf(marker) !== -1) {
      return f;
    }
  }
  return null;
}

function formatFileMetadata_(file, parentFolderId) {
  return {
    fileId: file.getId(),
    fileName: file.getName(),
    mimeType: file.getMimeType(),
    fileSize: file.getSize(),
    createdAt: file.getDateCreated().toISOString(),
    parentFolderId: parentFolderId,
    uploadStatus: 'uploaded',
  };
}

/**
 * A. Create (or locate) a single private team folder directly under CyRA_CTF_2027/
 */
function createTeamFolder(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  if (!teamId) {
    throw new Error('BadRequest: teamId is required');
  }

  var resolved = resolveTeamFolder_(payload, cfg);
  var teamFolderId = resolved.teamFolder.getId();

  return {
    folderId: teamFolderId,
    rootFolderId: resolved.root.getId(),
    teamFolderName: resolved.teamFolderName,
    participantIdsTeamFolderId: teamFolderId,
    paymentProofsTeamFolderId: teamFolderId,
    additionalDocsTeamFolderId: teamFolderId,
  };
}

/**
 * Legacy compatibility alias (no nested participant folders created).
 */
function createParticipantFolder(payload, cfg) {
  var info = createTeamFolder(payload, cfg);
  return {
    folderId: info.folderId,
    parentTeamFolderId: info.folderId,
    participantFolderName: info.teamFolderName,
  };
}

/**
 * B. Upload participant College ID directly into <TEAM_FOLDER>/<player-name>-id.<ext>
 */
function uploadParticipantID(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  var participantId = String(payload.participantId || '').trim();
  var idempotencyKey = String(payload.idempotencyKey || '').trim();
  if (!teamId || !participantId || !idempotencyKey) {
    throw new Error('BadRequest: teamId, participantId, and idempotencyKey are required');
  }

  var validated = decodeAndValidateUpload_(payload, 'college_id', cfg);
  var targetFolder = resolveTeamFolder_(payload, cfg).teamFolder;
  var playerSlug = sanitizeSlugSegment_(
    payload.participantName,
    'player-' + String(payload.participantOrder || 1)
  );

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existing) {
      return formatFileMetadata_(existing, targetFolder.getId());
    }

    var fileName = resolveUniqueFileName_(targetFolder, playerSlug + '-id', validated.extension);
    var blob = Utilities.newBlob(validated.bytes, validated.mimeType, fileName);
    var created = targetFolder.createFile(blob);
    created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    created.setDescription(
      'CyRA CTF 1.0 Participant ID | Team ' + teamId + ' | Participant ' + participantId + ' [cyra-idem:' + idempotencyKey + ']'
    );

    return formatFileMetadata_(created, targetFolder.getId());
  } finally {
    lock.releaseLock();
  }
}

/**
 * C. Upload payment proof directly into <TEAM_FOLDER>/payment-id.<ext>
 */
function uploadPaymentProof(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  var idempotencyKey = String(payload.idempotencyKey || '').trim();
  if (!teamId || !idempotencyKey) {
    throw new Error('BadRequest: teamId and idempotencyKey are required');
  }

  var validated = decodeAndValidateUpload_(payload, 'payment_proof', cfg);
  var targetFolder = resolveTeamFolder_(payload, cfg).teamFolder;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existing) {
      return formatFileMetadata_(existing, targetFolder.getId());
    }

    var fileName = resolveUniqueFileName_(targetFolder, 'payment-id', validated.extension);
    var blob = Utilities.newBlob(validated.bytes, validated.mimeType, fileName);
    var created = targetFolder.createFile(blob);
    created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    created.setDescription(
      'CyRA CTF 1.0 Payment Proof | Team ' + teamId + ' | Ref ' + String(payload.registrationReference || '') + ' [cyra-idem:' + idempotencyKey + ']'
    );

    return formatFileMetadata_(created, targetFolder.getId());
  } finally {
    lock.releaseLock();
  }
}

function uploadAdditionalDocument(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  var idempotencyKey = String(payload.idempotencyKey || '').trim();
  if (!teamId || !idempotencyKey) {
    throw new Error('BadRequest: teamId and idempotencyKey are required');
  }

  var validated = decodeAndValidateUpload_(payload, 'additional_document', cfg);
  var targetFolder = resolveTeamFolder_(payload, cfg).teamFolder;
  var baseSlug = sanitizeSlugSegment_(
    String(payload.originalFileName || '').replace(/\.[^.]+$/, ''),
    'additional-doc'
  );

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existing) {
      return formatFileMetadata_(existing, targetFolder.getId());
    }

    var fileName = resolveUniqueFileName_(targetFolder, baseSlug, validated.extension);
    var blob = Utilities.newBlob(validated.bytes, validated.mimeType, fileName);
    var created = targetFolder.createFile(blob);
    created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    created.setDescription('CyRA CTF 1.0 Document | Team ' + teamId + ' [cyra-idem:' + idempotencyKey + ']');

    return formatFileMetadata_(created, targetFolder.getId());
  } finally {
    lock.releaseLock();
  }
}

/**
 * D. Retrieve document metadata without exposing Drive sharing URLs
 */
function getDocumentMetadata(payload) {
  var fileId = String(payload.fileId || '').trim();
  if (!fileId) {
    throw new Error('BadRequest: fileId is required');
  }

  var file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) {
    throw new Error('NotFound: requested document has been trashed');
  }

  var parents = file.getParents();
  var parentFolderId = parents.hasNext() ? parents.next().getId() : '';
  return formatFileMetadata_(file, parentFolderId);
}

/**
 * E. Retrieve private document bytes for authenticated backend streaming
 */
function getDocument(payload) {
  var fileId = String(payload.fileId || '').trim();
  if (!fileId) {
    throw new Error('BadRequest: fileId is required');
  }

  var file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) {
    throw new Error('NotFound: requested document has been trashed');
  }

  var blob = file.getBlob();
  var parents = file.getParents();
  var parentFolderId = parents.hasNext() ? parents.next().getId() : '';

  return {
    fileId: file.getId(),
    fileName: file.getName(),
    mimeType: blob.getContentType() || file.getMimeType(),
    fileSize: file.getSize(),
    createdAt: file.getDateCreated().toISOString(),
    parentFolderId: parentFolderId,
    base64Content: Utilities.base64Encode(blob.getBytes()),
  };
}

/**
 * F. Archive old document in Archived_Documents/ and store replacement cleanly in <TEAM_FOLDER>/
 */
function replaceDocument(payload, cfg) {
  var existingFileId = String(payload.existingFileId || '').trim();
  var teamId = String(payload.teamId || '').trim();
  var docType = String(payload.documentType || '').trim();
  var idempotencyKey = String(payload.idempotencyKey || '').trim();
  var reason = String(payload.reason || 'Admin replacement').trim();

  if (!existingFileId || !teamId || !docType || !idempotencyKey) {
    throw new Error('BadRequest: existingFileId, teamId, documentType, and idempotencyKey are required');
  }

  var validated = decodeAndValidateUpload_(payload, docType, cfg);
  var resolved = resolveTeamFolder_(payload, cfg);
  var targetFolder = resolved.teamFolder;
  var archiveFolder = findOrCreateSubFolder_(resolved.root, CYRA_CONFIG_DEFAULTS.ARCHIVED_DOCS_DIR);

  var oldFile = DriveApp.getFileById(existingFileId);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existingNew = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existingNew) {
      return {
        archivedFileId: existingFileId,
        archivedFolderId: archiveFolder.getId(),
        replacementReason: reason,
        newDocument: formatFileMetadata_(existingNew, targetFolder.getId()),
      };
    }

    var safeRefPrefix = sanitizeSafeSegment_(payload.registrationReference, 'TEAM') + '_';
    var archivePrefix = safeRefPrefix + new Date().toISOString().replace(/[:.]/g, '-') + '_';
    oldFile.setName(archivePrefix + oldFile.getName());
    oldFile.moveTo(archiveFolder);

    var baseName =
      docType === 'college_id'
        ? sanitizeSlugSegment_(payload.participantName, 'player-' + String(payload.participantOrder || 1)) + '-id'
        : docType === 'payment_proof'
          ? 'payment-id'
          : sanitizeSlugSegment_(String(payload.originalFileName || '').replace(/\.[^.]+$/, ''), 'replaced-doc');

    var newFileName = resolveUniqueFileName_(targetFolder, baseName, validated.extension);
    var blob = Utilities.newBlob(validated.bytes, validated.mimeType, newFileName);
    var newFile = targetFolder.createFile(blob);
    newFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    newFile.setDescription(
      'CyRA CTF 1.0 Replaced Document (' + reason + ') | Replaced ' + existingFileId + ' [cyra-idem:' + idempotencyKey + ']'
    );

    return {
      archivedFileId: existingFileId,
      archivedFolderId: archiveFolder.getId(),
      replacementReason: reason,
      replacedAt: new Date().toISOString(),
      newDocument: formatFileMetadata_(newFile, targetFolder.getId()),
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * G. Trash files & team folder in Google Drive when an admin deletes a team or participant
 */
function trashFolderByNameIfPresent_(parentFolder, name) {
  if (!parentFolder || !name) return false;
  var iter = parentFolder.getFoldersByName(name);
  var trashed = false;
  while (iter.hasNext()) {
    var folder = iter.next();
    if (!folder.isTrashed()) {
      folder.setTrashed(true);
      trashed = true;
    }
  }
  return trashed;
}

function deleteDocuments(payload, cfg) {
  var fileIds = Array.isArray(payload.fileIds) ? payload.fileIds : [];
  var trashedFileIds = [];
  var trashedFolderCount = 0;

  for (var i = 0; i < fileIds.length; i++) {
    var fileId = String(fileIds[i] || '').trim();
    if (!fileId) continue;
    try {
      var file = DriveApp.getFileById(fileId);
      if (!file.isTrashed()) {
        file.setTrashed(true);
        trashedFileIds.push(fileId);
      }
    } catch (_err) {
      // Ignore already-deleted or unreachable file IDs
    }
  }

  var teamId = String(payload.teamId || '').trim();
  var registrationReference = String(payload.registrationReference || '').trim();
  var teamName = String(payload.teamName || '').trim();
  var driveFolderId = String(payload.driveFolderId || '').trim();

  if (payload.trashTeamFolders === true) {
    if (driveFolderId) {
      try {
        var directFolder = DriveApp.getFolderById(driveFolderId);
        if (!directFolder.isTrashed()) {
          directFolder.setTrashed(true);
          trashedFolderCount += 1;
        }
      } catch (_err2) {
        // Ignore missing folder ID
      }
    }

    if (teamId) {
      var root = getOrCreateRootFolder_(cfg);
      var flatName = buildTeamFolderName_(teamId, registrationReference, teamName);
      if (trashFolderByNameIfPresent_(root, flatName)) {
        trashedFolderCount += 1;
      }

      // Clean legacy pre-simplification category folders if present
      var legacyBaseName = buildTeamFolderName_(teamId, registrationReference, '');
      var legacyContainers = [
        CYRA_CONFIG_DEFAULTS.PARTICIPANT_IDS_DIR,
        CYRA_CONFIG_DEFAULTS.PAYMENT_PROOFS_DIR,
        CYRA_CONFIG_DEFAULTS.ADDITIONAL_DOCS_DIR,
        CYRA_CONFIG_DEFAULTS.ARCHIVED_DOCS_DIR,
      ];
      for (var c = 0; c < legacyContainers.length; c++) {
        var parentIter = root.getFoldersByName(legacyContainers[c]);
        if (parentIter.hasNext()) {
          if (trashFolderByNameIfPresent_(parentIter.next(), legacyBaseName)) {
            trashedFolderCount += 1;
          }
        }
      }
    }
  }

  return {
    trashedFileIds: trashedFileIds,
    trashedFileCount: trashedFileIds.length,
    trashedFolderCount: trashedFolderCount,
    deletedAt: new Date().toISOString(),
  };
}

function healthCheck(_payload, cfg) {
  var root = getOrCreateRootFolder_(cfg);
  return {
    status: 'healthy',
    service: 'cyra-ctf-apps-script-drive-bridge',
    rootFolderId: root.getId(),
    rootFolderName: root.getName(),
    maxFileSizeBytes: cfg.maxFileSizeBytes,
    replayWindowSeconds: cfg.replayWindowSeconds,
    timestamp: new Date().toISOString(),
  };
}
