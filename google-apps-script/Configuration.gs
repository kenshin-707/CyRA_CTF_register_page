/**
 * CyRA CTF 1.0 — Google Apps Script Configuration
 *
 * All secrets and deployment-specific IDs are loaded strictly from Script Properties:
 *   - APPS_SCRIPT_SHARED_SECRET : High-entropy shared secret matching Vercel env
 *   - GOOGLE_DRIVE_ROOT_FOLDER_ID : Target CyRA_CTF_2027 Google Drive root folder ID
 *   - MAX_FILE_SIZE_BYTES (optional, default 3670016 = 3.5 MB raw binary)
 *   - REPLAY_WINDOW_SECONDS (optional, default 300 seconds)
 */

var CYRA_CONFIG_DEFAULTS = {
  ROOT_FOLDER_NAME: 'CyRA_CTF_2027',
  PARTICIPANT_IDS_DIR: 'Participant_IDs',
  PAYMENT_PROOFS_DIR: 'Payment_Proofs',
  ADDITIONAL_DOCS_DIR: 'Additional_Documents',
  ARCHIVED_DOCS_DIR: 'Archived_Documents',
  MAX_FILE_SIZE_BYTES: 3670016, // 3.5 MB (~4.7 MB base64; fits safely within Vercel 4.5 MB & Apps Script payload caps)
  REPLAY_WINDOW_SECONDS: 300,
  FUTURE_CLOCK_SKEW_SECONDS: 60,
  REPLAY_CACHE_TTL_SECONDS: 600,
};

function getRequiredScriptProperty_(key) {
  var value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value || String(value).trim() === '') {
    throw new Error('Missing required Script Property: ' + key);
  }
  return String(value).trim();
}

function getOptionalScriptProperty_(key, fallback) {
  var value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value || String(value).trim() === '') {
    return fallback;
  }
  return String(value).trim();
}

function getAppsScriptConfig_() {
  var sharedSecret = getRequiredScriptProperty_('APPS_SCRIPT_SHARED_SECRET');
  if (sharedSecret.length < 24) {
    throw new Error('APPS_SCRIPT_SHARED_SECRET must be at least 24 characters');
  }

  var rootFolderId = getOptionalScriptProperty_('GOOGLE_DRIVE_ROOT_FOLDER_ID', '');
  var maxFileSizeBytes = Number(
    getOptionalScriptProperty_('MAX_FILE_SIZE_BYTES', String(CYRA_CONFIG_DEFAULTS.MAX_FILE_SIZE_BYTES))
  );
  var replayWindowSeconds = Number(
    getOptionalScriptProperty_(
      'REPLAY_WINDOW_SECONDS',
      String(CYRA_CONFIG_DEFAULTS.REPLAY_WINDOW_SECONDS)
    )
  );

  return {
    sharedSecret: sharedSecret,
    rootFolderId: rootFolderId,
    maxFileSizeBytes: isNaN(maxFileSizeBytes)
      ? CYRA_CONFIG_DEFAULTS.MAX_FILE_SIZE_BYTES
      : maxFileSizeBytes,
    replayWindowSeconds: isNaN(replayWindowSeconds)
      ? CYRA_CONFIG_DEFAULTS.REPLAY_WINDOW_SECONDS
      : replayWindowSeconds,
    futureClockSkewSeconds: CYRA_CONFIG_DEFAULTS.FUTURE_CLOCK_SKEW_SECONDS,
    replayCacheTtlSeconds: CYRA_CONFIG_DEFAULTS.REPLAY_CACHE_TTL_SECONDS,
  };
}
