# CyRA CTF 1.0 — Google Apps Script Drive Bridge Setup Guide

This directory contains the standalone **Google Apps Script Web App** that bridges your Vercel backend API and private **Google Drive** storage (`CyRA_CTF_2027/`) without needing Google Cloud OAuth/Service Account JSON keys.

---

## Folder Structure Created Automatically in Google Drive

```text
CyRA_CTF_2027/
  Participant_IDs/
    <REG_REF>_<TEAM_UUID_PREFIX>/
      PARTICIPANT_P01_<PARTICIPANT_ID_PREFIX>/
        college_id.jpg
  Payment_Proofs/
    <REG_REF>_<TEAM_UUID_PREFIX>/
      payment_screenshot.png
  Additional_Documents/
    <REG_REF>_<TEAM_UUID_PREFIX>/
  Archived_Documents/
    <REG_REF>_<TEAM_UUID_PREFIX>/
```

All files created by the script are set to `DriveApp.Access.PRIVATE` (`Permission.NONE`). Never share the root `CyRA_CTF_2027` folder publicly.

---

## Step-by-Step Deployment Instructions

1. Open [https://script.google.com/](https://script.google.com/) signed in with your dedicated CyRA Google account.
2. Click **New project** and rename it to `CyRA CTF 1.0 Drive Bridge`.
3. Enable `appsscript.json` editing in **Project Settings → Show "appsscript.json" manifest file in editor**.
4. Add/replace each file in the Apps Script editor using the files in `google-apps-script/`:
   - `appsscript.json`
   - `Configuration.gs`
   - `Authentication.gs`
   - `DriveService.gs`
   - `Code.gs`
5. Create a private folder named `CyRA_CTF_2027` in Google Drive (or copy an existing folder ID from `https://drive.google.com/drive/folders/<FOLDER_ID>`).
6. Generate a high-entropy shared secret locally (at least 32 characters):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
7. In Apps Script **Project Settings → Script Properties**, add:
   - `GOOGLE_DRIVE_ROOT_FOLDER_ID` = `<your Google Drive CyRA_CTF_2027 folder ID>`
   - `APPS_SCRIPT_SHARED_SECRET` = `<the exact 64-hex shared secret generated above>`
   - *(Optional)* `MAX_FILE_SIZE_BYTES` = `3670016` (default 3.5 MB raw binary)
   - *(Optional)* `REPLAY_WINDOW_SECONDS` = `300`
8. Click **Deploy → New deployment**:
   - **Select type**: `Web app`
   - **Execute as**: `Me (your dedicated CyRA Google account)`
   - **Who has access**: `Anyone` *(required so your Vercel server can reach the HTTPS URL; every request is still authenticated using HMAC-SHA256 + timestamp + replay protection in `Authentication.gs` — the URL itself is never treated as authentication)*
9. Authorize the requested Google Drive permission when prompted, then copy the generated **Web app URL** (`https://script.google.com/macros/s/.../exec`).
10. Add these variables to **Vercel → Project Settings → Environment Variables** (and `services/credential-service/.env` locally):
    - `APPS_SCRIPT_WEB_APP_URL` = `https://script.google.com/macros/s/.../exec`
    - `APPS_SCRIPT_SHARED_SECRET` = `<same 64-hex shared secret>`
    - `GOOGLE_DRIVE_ROOT_FOLDER_ID` = `<same root folder ID>`
    *(Do NOT use any `VITE_` prefix on these variables.)*
11. Redeploy Vercel (`vercel --prod` or push to your connected Git branch).
12. Test the live bridge from your local workspace:
    ```bash
    cd services/credential-service
    npm run test:apps-script
    ```
13. Verify in Google Drive that `CyRA_CTF_2027/Participant_IDs`, `Payment_Proofs`, `Additional_Documents`, and `Archived_Documents` were created cleanly and the test image appears in the test participant folder.

---

## Updating and Redeploying Apps Script After Code Changes

Important: Saving `.gs` files alone does **not** update the live Web App URL. Whenever you edit any `.gs` file:
1. Click **Deploy → Manage deployments**.
2. Click the **Edit (pencil)** icon next to your active Web App deployment.
3. Change **Version** from current to **New version**.
4. Click **Deploy** — the Web App URL remains the same and now runs the new version.

---

## Payload & Quota Notes

- Vercel Serverless Functions impose a **4.5 MB** HTTP request body cap.
- Apps Script `doPost` JSON payloads include ~33% base64 encoding overhead plus Drive upload execution time limits.
- Keep individual raw documents at or below **3.5 MB** (`APPS_SCRIPT_MAX_FILE_BYTES=3670016`). The CyRA frontend automatically compresses oversized JPEG/PNG/WebP images before upload so large camera photos succeed reliably.
