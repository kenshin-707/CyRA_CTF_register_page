/**
 * CyRA CTF 1.0 — Google Apps Script Web App Entrypoint
 */

function jsonResponse_(statusCode, body) {
  var payload = Object.assign({ statusCode: statusCode }, body);
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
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
    } catch (_parseErr) {
      return jsonResponse_(400, { ok: false, error: 'BadRequest: invalid JSON payload' });
    }

    var auth = authenticateSignedRequest_(envelope);
    var data;

    switch (auth.operation) {
      case 'healthCheck':
        data = healthCheck(auth.payload, auth.config);
        break;
      case 'createTeamFolder':
        data = createTeamFolder(auth.payload, auth.config);
        break;
      case 'createParticipantFolder':
        data = createParticipantFolder(auth.payload, auth.config);
        break;
      case 'uploadParticipantID':
        data = uploadParticipantID(auth.payload, auth.config);
        break;
      case 'uploadPaymentProof':
        data = uploadPaymentProof(auth.payload, auth.config);
        break;
      case 'uploadAdditionalDocument':
        data = uploadAdditionalDocument(auth.payload, auth.config);
        break;
      case 'getDocumentMetadata':
        data = getDocumentMetadata(auth.payload, auth.config);
        break;
      case 'getDocument':
        data = getDocument(auth.payload, auth.config);
        break;
      case 'replaceDocument':
        data = replaceDocument(auth.payload, auth.config);
        break;
      case 'deleteDocuments':
        data = deleteDocuments(auth.payload, auth.config);
        break;
      default:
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
    else if (message.indexOf('NotFound:') === 0) code = 404;

    return jsonResponse_(code, {
      ok: false,
      error: message,
    });
  }
}
