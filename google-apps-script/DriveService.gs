/**
 * CyRA CTF 1.0 — Google Drive Storage Service (Apps Script Layer)
 *
 * Maintains private folder hierarchy:
 *   CyRA_CTF_2027/
 *     Participant_IDs/
 *       <TEAM_FOLDER>/
 *         <PARTICIPANT_FOLDER>/
 *           college_id.<ext>
 *     Payment_Proofs/
 *       <TEAM_FOLDER>/
 *         payment_screenshot.<ext>
 *     Additional_Documents/
 *       <TEAM_FOLDER>/
 *     Archived_Documents/
 *       <TEAM_FOLDER>/
 *
 * All uploaded files remain strictly PRIVATE (DriveApp.Access.PRIVATE).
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
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
  return cleaned || fallback;
}

function buildTeamFolderName_(teamId, registrationReference) {
  var safeId = sanitizeSafeSegment_(teamId, 'TEAM');
  var safeRef = registrationReference ? sanitizeSafeSegment_(registrationReference, '') : '';
  return safeRef ? safeRef + '_' + safeId.slice(0, 8) : 'TEAM_' + safeId;
}

function buildParticipantFolderName_(participantId, participantOrder) {
  var safeId = sanitizeSafeSegment_(participantId, 'PARTICIPANT');
  var orderPrefix = participantOrder ? 'P' + String(participantOrder).padStart(2, '0') + '_' : '';
  return 'PARTICIPANT_' + orderPrefix + safeId.slice(0, 12);
}

function getOrCreateRootFolder_(cfg) {
  var props = PropertiesService.getScriptProperties();
  if (cfg.rootFolderId) {
    try {
      var byId = DriveApp.getFolderById(cfg.rootFolderId);
      byId.getName(); // ensure accessible
      return byId;
    } catch (err) {
      throw new Error('Configured GOOGLE_DRIVE_ROOT_FOLDER_ID is inaccessible: ' + err.message);
    }
  }

  var existing = DriveApp.getFoldersByName(CYRA_CONFIG_DEFAULTS.ROOT_FOLDER_NAME);
  var folder = existing.hasNext()
    ? existing.next()
    : DriveApp.createFolder(CYRA_CONFIG_DEFAULTS.ROOT_FOLDER_NAME);

  props.setProperty('GOOGLE_DRIVE_ROOT_FOLDER_ID', folder.getId());
  return folder;
}

function findOrCreateSubFolder_(parentFolder, name) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var iter = parentFolder.getFoldersByName(name);
    if (iter.hasNext()) {
      return iter.next();
    }
    var created = parentFolder.createFolder(name);
    created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    return created;
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateCategoryFolders_(cfg) {
  var root = getOrCreateRootFolder_(cfg);
  return {
    root: root,
    participantIds: findOrCreateSubFolder_(root, CYRA_CONFIG_DEFAULTS.PARTICIPANT_IDS_DIR),
    paymentProofs: findOrCreateSubFolder_(root, CYRA_CONFIG_DEFAULTS.PAYMENT_PROOFS_DIR),
    additionalDocs: findOrCreateSubFolder_(root, CYRA_CONFIG_DEFAULTS.ADDITIONAL_DOCS_DIR),
    archivedDocs: findOrCreateSubFolder_(root, CYRA_CONFIG_DEFAULTS.ARCHIVED_DOCS_DIR),
  };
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
  var ext = mimeMap[mimeType];
  if (!ext) {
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
      'BadRequest: file size (' + bytes.length + ' bytes) exceeds Apps Script limit (' + cfg.maxFileSizeBytes + ' bytes)'
    );
  }

  validateFileSignature_(bytes, mimeType);

  return {
    documentType: docType,
    mimeType: mimeType,
    extension: ext,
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
 * A. Create (or locate) team folders using unique team ID + readable reference
 */
function createTeamFolder(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  if (!teamId) {
    throw new Error('BadRequest: teamId is required');
  }
  var registrationReference = String(payload.registrationReference || '').trim();
  var teamFolderName = buildTeamFolderName_(teamId, registrationReference);
  var categories = getOrCreateCategoryFolders_(cfg);

  var participantTeamFolder = findOrCreateSubFolder_(categories.participantIds, teamFolderName);
  var paymentTeamFolder = findOrCreateSubFolder_(categories.paymentProofs, teamFolderName);
  var additionalTeamFolder = findOrCreateSubFolder_(categories.additionalDocs, teamFolderName);

  return {
    folderId: participantTeamFolder.getId(),
    rootFolderId: categories.root.getId(),
    teamFolderName: teamFolderName,
    participantIdsTeamFolderId: participantTeamFolder.getId(),
    paymentProofsTeamFolderId: paymentTeamFolder.getId(),
    additionalDocsTeamFolderId: additionalTeamFolder.getId(),
  };
}

/**
 * B. Create (or locate) participant-specific folder inside the team's Participant_IDs folder
 */
function createParticipantFolder(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  var participantId = String(payload.participantId || '').trim();
  if (!teamId || !participantId) {
    throw new Error('BadRequest: teamId and participantId are required');
  }

  var teamFolders = createTeamFolder(payload, cfg);
  var participantIdsTeamFolder = DriveApp.getFolderById(teamFolders.participantIdsTeamFolderId);
  var folderName = buildParticipantFolderName_(participantId, payload.participantOrder);
  var participantFolder = findOrCreateSubFolder_(participantIdsTeamFolder, folderName);

  return {
    folderId: participantFolder.getId(),
    parentTeamFolderId: participantIdsTeamFolder.getId(),
    participantFolderName: folderName,
  };
}

/**
 * C. Upload participant College ID image inside Participant_IDs/<TEAM>/<PARTICIPANT>/college_id.<ext>
 */
function uploadParticipantID(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  var participantId = String(payload.participantId || '').trim();
  var idempotencyKey = String(payload.idempotencyKey || '').trim();
  if (!teamId || !participantId || !idempotencyKey) {
    throw new Error('BadRequest: teamId, participantId, and idempotencyKey are required');
  }

  var validated = decodeAndValidateUpload_(payload, 'college_id', cfg);
  var folderInfo = createParticipantFolder(payload, cfg);
  var targetFolder = DriveApp.getFolderById(folderInfo.folderId);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existing) {
      return formatFileMetadata_(existing, targetFolder.getId());
    }

    var fileName = 'college_id.' + validated.extension;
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
 * D. Upload payment proof inside Payment_Proofs/<TEAM>/payment_screenshot.<ext>
 */
function uploadPaymentProof(payload, cfg) {
  var teamId = String(payload.teamId || '').trim();
  var idempotencyKey = String(payload.idempotencyKey || '').trim();
  if (!teamId || !idempotencyKey) {
    throw new Error('BadRequest: teamId and idempotencyKey are required');
  }

  var validated = decodeAndValidateUpload_(payload, 'payment_proof', cfg);
  var teamFolders = createTeamFolder(payload, cfg);
  var targetFolder = DriveApp.getFolderById(teamFolders.paymentProofsTeamFolderId);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existing) {
      return formatFileMetadata_(existing, targetFolder.getId());
    }

    var fileName = 'payment_screenshot.' + validated.extension;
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
  var teamFolders = createTeamFolder(payload, cfg);
  var targetFolder = DriveApp.getFolderById(teamFolders.additionalDocsTeamFolderId);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existing) {
      return formatFileMetadata_(existing, targetFolder.getId());
    }

    var baseName = sanitizeSafeSegment_(payload.originalFileName, 'additional_doc');
    var fileName = baseName + '.' + validated.extension;
    var blob = Utilities.newBlob(validated.bytes, validated.mimeType, fileName);
    var created = targetFolder.createFile(blob);
    created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    created.setDescription('CyRA CTF 1.0 Additional Document | Team ' + teamId + ' [cyra-idem:' + idempotencyKey + ']');

    return formatFileMetadata_(created, targetFolder.getId());
  } finally {
    lock.releaseLock();
  }
}

/**
 * E. Retrieve document metadata without exposing Drive sharing URLs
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
 * F. Retrieve private document bytes for authenticated backend streaming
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
 * G. Archive old document to Archived_Documents/<TEAM>/ and store replacement cleanly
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
  var categories = getOrCreateCategoryFolders_(cfg);
  var teamFolderName = buildTeamFolderName_(teamId, payload.registrationReference);
  var archiveTeamFolder = findOrCreateSubFolder_(categories.archivedDocs, teamFolderName);

  var oldFile = DriveApp.getFileById(existingFileId);
  var oldParents = oldFile.getParents();
  var targetFolder = oldParents.hasNext() ? oldParents.next() : null;

  if (!targetFolder) {
    if (docType === 'college_id') {
      targetFolder = DriveApp.getFolderById(createParticipantFolder(payload, cfg).folderId);
    } else if (docType === 'payment_proof') {
      targetFolder = DriveApp.getFolderById(createTeamFolder(payload, cfg).paymentProofsTeamFolderId);
    } else {
      targetFolder = DriveApp.getFolderById(createTeamFolder(payload, cfg).additionalDocsTeamFolderId);
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existingNew = findExistingByIdempotencyKey_(targetFolder, idempotencyKey);
    if (existingNew) {
      return {
        archivedFileId: existingFileId,
        archivedFolderId: archiveTeamFolder.getId(),
        replacementReason: reason,
        newDocument: formatFileMetadata_(existingNew, targetFolder.getId()),
      };
    }

    // Move previous file to Archived_Documents/<TEAM>/ with timestamp prefix (preserve evidence)
    var archivePrefix = new Date().toISOString().replace(/[:.]/g, '-') + '_';
    oldFile.setName(archivePrefix + oldFile.getName());
    oldFile.moveTo(archiveTeamFolder);

    var newFileName =
      docType === 'college_id'
        ? 'college_id.' + validated.extension
        : docType === 'payment_proof'
          ? 'payment_screenshot.' + validated.extension
          : sanitizeSafeSegment_(payload.originalFileName, 'replaced_doc') + '.' + validated.extension;

    var blob = Utilities.newBlob(validated.bytes, validated.mimeType, newFileName);
    var newFile = targetFolder.createFile(blob);
    newFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    newFile.setDescription(
      'CyRA CTF 1.0 Replaced Document (' + reason + ') | Replaced ' + existingFileId + ' [cyra-idem:' + idempotencyKey + ']'
    );

    return {
      archivedFileId: existingFileId,
      archivedFolderId: archiveTeamFolder.getId(),
      replacementReason: reason,
      replacedAt: new Date().toISOString(),
      newDocument: formatFileMetadata_(newFile, targetFolder.getId()),
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * H. Trash files & team/participant folders in Google Drive when an admin deletes a team or participant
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
  if (teamId) {
    var categories = getOrCreateCategoryFolders_(cfg);
    var teamFolderName = buildTeamFolderName_(teamId, registrationReference);

    if (payload.trashTeamFolders === true) {
      var parents = [
        categories.participantIds,
        categories.paymentProofs,
        categories.additionalDocs,
        categories.archivedDocs,
      ];
      for (var p = 0; p < parents.length; p++) {
        if (trashFolderByNameIfPresent_(parents[p], teamFolderName)) {
          trashedFolderCount += 1;
        }
      }
    } else if (payload.participantId) {
      var teamIter = categories.participantIds.getFoldersByName(teamFolderName);
      if (teamIter.hasNext()) {
        var teamFolder = teamIter.next();
        var participantFolderName = buildParticipantFolderName_(
          String(payload.participantId),
          payload.participantOrder
        );
        if (trashFolderByNameIfPresent_(teamFolder, participantFolderName)) {
          trashedFolderCount += 1;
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
  var categories = getOrCreateCategoryFolders_(cfg);
  return {
    status: 'healthy',
    service: 'cyra-ctf-apps-script-drive-bridge',
    rootFolderId: categories.root.getId(),
    rootFolderName: categories.root.getName(),
    maxFileSizeBytes: cfg.maxFileSizeBytes,
    replayWindowSeconds: cfg.replayWindowSeconds,
    timestamp: new Date().toISOString(),
  };
}
