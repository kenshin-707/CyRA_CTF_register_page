import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { exchange } from '../storage/bridge.js';
import type { StorageConfig } from '../config/env.js';

export const hash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
export interface Identity {
  teamId: string;
  registrationReference: string;
  teamName: string;
}
export interface PdfStore {
  readonly provider: 'drive';
  readonly target: string;
  health(): Promise<void>;
  provision?(count: number): Promise<string[]>;
  putBound?(
    team: Identity,
    bytes: Buffer,
    fileId: string,
    digest: string,
    pages: number,
  ): Promise<string>;
  // null means confirmed absence only. Unknown outcomes must throw.
  inspect(team: Identity, fileId: string, digest: string): Promise<number | null>;
  reserve(team: Identity): Promise<string>;
  put(team: Identity, bytes: Buffer, fileId: string): Promise<string>;
  read(team: Identity, fileId: string, digest: string): Promise<Buffer>;
}
const operations = ['pdfHealth', 'reservePdfId', 'writePdf', 'inspectPdf', 'readTeamPdf'];
const validId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{10,128}$/.test(id);
const denied = () => Error('PDF storage verification failed');

export function pdfDriveFromEnv(env: NodeJS.ProcessEnv): PdfStore {
  const upload = env.PDF_STORAGE_UPLOAD_HMAC_SECRET ?? '';
  const admin = env.PDF_STORAGE_ADMIN_HMAC_SECRET ?? '';
  if ([upload, admin].includes(env.CREDENTIAL_ENCRYPTION_KEY?.toLowerCase() ?? '')) throw denied();
  return driveFiles(
    {
      url: env.PDF_STORAGE_BRIDGE_URL ?? '',
      root: env.PDF_DRIVE_ROOT_FOLDER_ID ?? '',
      upload,
      admin,
    },
    env.PDF_UPLOAD_MODE === 'preallocated',
  );
}

// Keys rotate independently of the durable deployment and folder identity.
export function driveFiles(config: StorageConfig, optimized = false): PdfStore {
  const c = Object.freeze({ ...config });
  if (
    !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{10,200}\/exec$/.test(c.url) ||
    !validId(c.root) ||
    c.upload === c.admin ||
    ![c.upload, c.admin].every((k) => /^[0-9a-f]{64}$/.test(k))
  )
    throw denied();
  const target = hash(JSON.stringify(['pdf-1', c.url, c.root]));
  async function health() {
    const challenge = hash(randomUUID());
    const proof = createHmac('sha256', c.admin)
      .update('pdf-health.' + challenge)
      .digest('hex');
    const d = await exchange(c, 'pdfHealth', { challenge });
    if (
      d.service !== 'CyRA_Storage_Bridge' ||
      d.revision !== 'pdf-1' ||
      JSON.stringify(d.operations) !== JSON.stringify(operations) ||
      d.limitExclusive !== 3000000 ||
      d.rootHash !== hash(c.root) ||
      d.urlHash !== hash(c.url) ||
      typeof d.adminProof !== 'string' ||
      !/^[a-f0-9]{64}$/.test(d.adminProof) ||
      !timingSafeEqual(Buffer.from(proof), Buffer.from(d.adminProof))
    )
      throw denied();
  }
  let readiness: Promise<void> | undefined;
  let until = 0;
  async function call(op: string, payload: Record<string, unknown>) {
    if (!readiness || until <= Date.now()) {
      until = Date.now() + 120000;
      readiness = health().catch((error) => {
        readiness = undefined;
        throw error;
      });
    }
    await readiness;
    const data = await exchange(c, op, { ...payload, root: c.root });
    if (
      data.root !== c.root ||
      !validId(data.fileId) ||
      (op !== 'reservePdfId' && data.fileId !== payload.fileId)
    )
      throw denied();
    return data;
  }
  function size(data: Record<string, unknown>, digest: string) {
    const n = data.size;
    if (
      data.found !== true ||
      data.sha256 !== digest ||
      typeof n !== 'number' ||
      !Number.isInteger(n) ||
      n <= 0 ||
      n >= 3000000
    )
      throw denied();
    return n;
  }
  return {
    provider: 'drive',
    ...(optimized
      ? {
          async provision(count: number) {
            if (!Number.isInteger(count) || count < 1 || count > 100) throw denied();
            const d = await exchange(c, 'provisionPdfIds', {
              root: c.root,
              count,
              urlHash: hash(c.url),
            });
            if (
              d.root !== c.root ||
              !Array.isArray(d.ids) ||
              d.ids.length !== count ||
              !d.ids.every(validId) ||
              new Set(d.ids).size !== count
            )
              throw denied();
            return d.ids as string[];
          },
          async putBound(
            team: Identity,
            bytes: Buffer,
            fileId: string,
            digest: string,
            pages: number,
          ) {
            if (
              !bytes.length ||
              bytes.length >= 3000000 ||
              !validId(fileId) ||
              !Number.isInteger(pages) ||
              pages < 1 ||
              pages > 4
            )
              throw denied();
            // Digest and page count come from the validated backend buffer and order.
            const challenge = hash(randomUUID());
            const proof = createHmac('sha256', c.admin)
              .update('pdf-bound.' + challenge)
              .digest('hex');
            const d = await exchange(c, 'writeBoundPdf', {
              ...team,
              fileId,
              sha256: digest,
              root: c.root,
              pages,
              challenge,
              urlHash: hash(c.url),
              base64Content: bytes.toString('base64'),
            });
            if (
              d.root !== c.root ||
              d.fileId !== fileId ||
              d.revision !== 'pdf-bound-1' ||
              d.pages !== pages ||
              size(d, digest) !== bytes.length ||
              typeof d.adminProof !== 'string' ||
              !/^[a-f0-9]{64}$/.test(d.adminProof) ||
              !timingSafeEqual(Buffer.from(proof), Buffer.from(d.adminProof))
            )
              throw denied();
            return fileId;
          },
        }
      : {}),
    target,
    health,
    async reserve() {
      const d = await call('reservePdfId', {});
      return d.fileId as string;
    },
    async inspect(team, fileId, sha256) {
      const d = await call('inspectPdf', { ...team, fileId, sha256 });
      if ('base64Content' in d) throw denied();
      if (d.found === false) return null;
      return size(d, sha256);
    },
    async put(team, bytes, fileId) {
      if (!bytes.length || bytes.length >= 3000000) throw denied();
      const sha256 = hash(bytes);
      const d = await call('writePdf', {
        ...team,
        fileId,
        sha256,
        base64Content: bytes.toString('base64'),
      });
      if (size(d, sha256) !== bytes.length) throw denied();
      return fileId;
    },
    async read(team, fileId, sha256) {
      const d = await call('readTeamPdf', { ...team, fileId, sha256 });
      const expected = size(d, sha256);
      if (typeof d.base64Content !== 'string') throw denied();
      const bytes = Buffer.from(d.base64Content, 'base64');
      if (
        bytes.length !== expected ||
        bytes.toString('base64') !== d.base64Content ||
        hash(bytes) !== sha256
      )
        throw denied();
      return bytes;
    },
  };
}

export function resolveStore(
  stores: readonly PdfStore[],
  order: { storage_provider: string; storage_target: string },
) {
  const matches = stores.filter(
    (s) => s.provider === order.storage_provider && s.target === order.storage_target,
  );
  if (matches.length !== 1) throw denied();
  return matches[0];
}
