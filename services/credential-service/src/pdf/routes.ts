import { freshSchema } from '../config/schema.js';
import { Router, type Request, type Response } from 'express';
import { randomBytes } from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { getSupabaseAdmin as db } from '../config/supabase.js';
import {
  HOST_COLLEGE_NAME,
  isHostCollegeName,
  normalizeIndianPhoneToE164,
} from '../lib/registrationValidation.js';
import { AuthFailure, requireAdmin, verifyAdminStepUpPassword } from '../security/auth.js';
import { encryptPassword, generateSecurePassword } from '../security/crypto.js';
import { buildBankRedirectUrl, generatePaymentReference, isRealPaymentEnabled, loadBankGatewayConfig } from '../payment/gateway.js';
import { hash, resolveStore, type PdfStore } from './storage.js';
import { inspect } from './inspect.js';
import { PDF_LIMIT, PdfValidationError } from './validate.js';

const participant = z.object({
  full_name: z.string().trim().min(2).max(120),
  ctf_username: z
    .string()
    .trim()
    .regex(/^[\w-]{3,32}$/),
  college_name: z.string().trim().min(3).max(200),
  phone_number: z.string().trim().transform(normalizeIndianPhoneToE164),
  email: z.string().trim().email(),
  is_leader: z.boolean(),
});
export const registration = z
  .object({
    teamName: z.string().trim().min(2).max(120),
    teamCategory: z.enum(['internal', 'external']),
    collegeName: z.string().trim().min(3).max(200),
    acceptedTermsAndPrivacy: z.literal(true),
    participants: z.array(participant).min(1).max(4),
  })
  .strict()
  .refine(
    (t) =>
      t.participants.every((p, i) => p.is_leader === (i === 0)) &&
      ['email', 'ctf_username'].every(
        (k) =>
          new Set(t.participants.map((p) => p[k as 'email' | 'ctf_username'].toLowerCase()))
            .size === t.participants.length,
      ) &&
      (t.teamCategory === 'internal' ||
        ![t.collegeName, ...t.participants.map((p) => p.college_name)].some(isHostCollegeName)),
  )
  .transform((t) =>
    t.teamCategory === 'external'
      ? t
      : {
          ...t,
          collegeName: HOST_COLLEGE_NAME,
          participants: t.participants.map((p) => ({ ...p, college_name: HOST_COLLEGE_NAME })),
        },
  );

const secret = () => randomBytes(32).toString('hex');
const parseKey = (req: Request) =>
  hash(
    z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.headers['x-pdf-session']),
  );
async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await db().rpc(name, args).abortSignal(AbortSignal.timeout(6000));
  if (error) throw Error('Operation failed');
  return data;
}

async function lookup(key: string) {
  const { data, error } = await db()
    .from('pdf_orders')
    .select('*,teams!inner(team_size,registration_reference,team_name)')
    .eq('session_hash', key)
    .abortSignal(AbortSignal.timeout(6000))
    .single();
  if (error || !data) throw Error();
  return data;
}
type Order = Awaited<ReturnType<typeof lookup>>;
const identity = (o: Order) => ({
  teamId: o.team_id,
  registrationReference: o.teams.registration_reference,
  teamName: o.teams.team_name,
});
function summary(o: Order) {
  const status = o.completed_at
    ? 'complete'
    : o.file_id
      ? 'stored'
      : o.paid_at
        ? 'paid'
        : o.payment_status === 'cancelled'
          ? 'cancelled'
          : o.payment_status === 'failed'
            ? 'failed'
            : o.payment_status === 'uncertain'
              ? 'uncertain'
              : 'pending';
  return {
    status,
    paymentStatus: o.payment_status ?? (o.paid_at ? 'paid' : 'pending'),
    size: o.teams.team_size,
    reference: o.teams.registration_reference,
    paymentReference: o.payment_session_ref ?? undefined,
    teamName: o.teams.team_name,
    amount: o.amount,
    ...(o.payment_attempts ? { attempt: o.payment_attempts } : {}),
    ...(o.last_payment_error ? { error: o.last_payment_error } : {}),
  };
}
const finishing = new Set<string>();
async function finish(order: Order) {
  if (!order.paid_at || !order.file_id || order.completed_at) return summary(order);
  if (finishing.has(order.team_id)) throw Error('Completion in progress');
  finishing.add(order.team_id);
  try {
    const current = await lookup(order.session_hash);
    if (
      process.env.PDF_UPLOAD_MODE === 'preallocated' &&
      !current.completed_at &&
      (await rpc('pdf_claim_issuance', { p_hash: current.session_hash })) !== true
    )
      throw Error('Completion already in progress');
    return await issueCredentials(current);
  } finally {
    finishing.delete(order.team_id);
  }
}
async function issueCredentials(o: Order) {
  if (!o.paid_at || !o.file_id || o.completed_at) return summary(o);
  const { data, error } = await db()
    .from('participants')
    .select('id,full_name,ctf_username')
    .eq('team_id', o.team_id)
    .order('participant_order');
  if (error || data?.length !== o.teams.team_size) throw Error();
  const env = getEnv();
  // Generate 1 independent team password + N independent individual passwords in one batch.
  const seenPasswords = new Set<string>();
  const nextUniquePassword = () => {
    for (;;) {
      const candidate = generateSecurePassword(20);
      if (!seenPasswords.has(candidate)) {
        seenPasswords.add(candidate);
        return candidate;
      }
    }
  };
  const teamPassword = nextUniquePassword();
  const teamCredentialPayload = encryptPassword(
    teamPassword,
    env.encryptionKeys,
    env.activeKeyVersion,
  );
  const credentials = data.map((p) => ({
    name: p.full_name ?? p.ctf_username,
    username: p.ctf_username,
    password: nextUniquePassword(),
  }));
  const rows = data.map((p, i) => ({
    id: p.id,
    ...encryptPassword(credentials[i].password, env.encryptionKeys, env.activeKeyVersion),
  }));
  const issued = await rpc('pdf_finish_atomic', {
    p_hash: o.session_hash,
    p_rows: rows,
    p_team_credential: teamCredentialPayload,
  });
  if (typeof issued !== 'boolean') throw Error();
  return {
    ...summary(o),
    status: 'complete',
    teamCredentials: issued
      ? { teamName: o.teams.team_name, password: teamPassword }
      : undefined,
    credentials: issued ? credentials : undefined,
  };
}
const multipart = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: PDF_LIMIT, fields: 0, parts: 2 },
}).single('pdf');
async function upload(req: Request, res: Response, o: Order, store: PdfStore) {
  if (!o.paid_at || o.completed_at || o.file_id)
    return res.status(409).json({ error: 'Check payment and upload status.' });
  try {
    await new Promise<void>((resolve, reject) => {
      multipart(req, res, (e) => (e ? reject(e) : resolve()));
    });
  } catch (e) {
    return res.status(400).json({
      error:
        e instanceof multer.MulterError && e.code === 'LIMIT_FILE_SIZE'
          ? 'Choose a PDF below 3 MB (3,000,000 bytes).'
          : 'Select a single PDF file.',
    });
  }
  const bytes = req.file?.buffer;
  if (!bytes || req.file?.mimetype !== 'application/pdf')
    return res.status(400).json({ error: 'Select a PDF.' });
  try {
    await inspect(bytes, o.teams.team_size);
  } catch (e) {
    if (e instanceof PdfValidationError) return res.status(400).json({ error: e.message });
    return res
      .status(503)
      .set('Retry-After', '5')
      .json({ error: 'PDF validation is temporarily unavailable. Please retry in a few seconds.' });
  }
  const digest = hash(bytes);
  if (o.digest && o.digest !== digest)
    return res
      .status(409)
      .json({ code: 'original_required', error: 'Reselect the exact original PDF to resume.' });
  const args = {
    p_hash: o.session_hash,
    p_digest: digest,
    p_limit: Math.min(10, getEnv().uploads.limit),
  };
  // A null grant is contention. Only an explicit empty result permits remote allocation.
  const grant = store.putBound
    ? z
        .object({
          token: z.string().uuid(),
          file: z
            .string()
            .regex(/^[\w-]{10,128}$/)
            .nullable(),
          empty: z.boolean(),
        })
        .strict()
        .nullable()
        .parse(
          await rpc('pdf_begin_bound', {
            ...args,
            p_target: store.target,
            p_size: bytes.length,
          }),
        )
    : null;
  const token = store.putBound ? grant?.token : await rpc('pdf_transfer', args);
  if (!token)
    return res
      .status(429)
      .set('Retry-After', '15')
      .json({ error: 'Upload busy or awaiting recovery. Check again later.' });
  const team = identity(o);
  if (
    grant &&
    (grant.empty !== (grant.file === null) || (o.reserved_id && grant.file !== o.reserved_id))
  )
    throw Error('Invalid storage grant');
  let file: string;
  if (grant?.file && store.putBound) {
    file = grant.file;
    await writeBoundWithRecovery(store, team, bytes, file, digest, o.teams.team_size);
  } else {
    // Baseline or an explicitly empty inventory. Bind before attempting creation.
    file = o.reserved_id ?? (await store.reserve(team));
    const bound = await rpc('pdf_bind_storage', {
      p_hash: o.session_hash,
      p_token: token,
      p_digest: digest,
      p_target: store.target,
      p_file: file,
      p_size: bytes.length,
    });
    if (bound !== file) throw Error('Unconfirmed storage identity');
    if ((await store.put(team, bytes, file)) !== file) throw Error('Unexpected storage identity');
  }
  const receipt = await rpc('pdf_transfer', { ...args, p_token: token, p_file: file });
  if (receipt !== token) throw Error('Unconfirmed transfer');
  return res.json({ ...summary(o), status: 'stored' });
}
// Never retry a write on an unknown metadata result. The browser also checks
// order status before retrying, including after process or connection loss.
export async function writeBoundWithRecovery(
  store: PdfStore,
  team: ReturnType<typeof identity>,
  bytes: Buffer,
  id: string,
  digest: string,
  pages: number,
) {
  if (!store.putBound) throw Error('Optimized storage unavailable');
  try {
    if ((await store.putBound(team, bytes, id, digest, pages)) === id) return;
  } catch {
    // An ambiguous receipt is neither proof of success nor proof of absence.
  }
  const size = await store.inspect(team, id, digest);
  if (size === bytes.length) return;
  if (size !== null) throw Error('Storage size mismatch');
  if ((await store.putBound(team, bytes, id, digest, pages)) !== id)
    throw Error('Unexpected storage identity');
}

async function reconcileStorage(o: Order, store: PdfStore) {
  if (!o.paid_at || o.file_id || !o.reserved_id) return o;
  if (!o.digest || !o.attempted_at) throw Error('Incomplete transfer identity');
  const size = await store.inspect(identity(o), o.reserved_id, o.digest);
  if (size === null) return o;
  if (o.storage_bytes != null && size !== o.storage_bytes) throw Error('Storage size mismatch');
  const committed = await rpc('pdf_reconcile_storage', {
    p_hash: o.session_hash,
    p_attempted: o.attempted_at,
    p_target: store.target,
    p_file: o.reserved_id,
    p_digest: o.digest,
    p_size: size,
  });
  if (committed !== true) throw Error('Receipt not confirmed');
  return lookup(o.session_hash);
}

// Shared canonical handlers used by both /register/payment/* and /api/pdf/*.
export async function initiatePaymentOrder(req: Request, res: Response, target: string) {
  const key = parseKey(req);
  const parsed = registration.parse(req.body);
  const paymentReference = generatePaymentReference();
  const created = (await rpc('pdf_create_payment_order', {
    p_hash: key,
    p_input: parsed,
    p_target: target,
    p_payment_ref: paymentReference,
  })) as {
    payment_reference: string;
    amount: number;
    team_size: number;
    registration_reference: string;
    team_name: string;
    payment_status: string;
    status: string;
  };
  const config = loadBankGatewayConfig();
  const paymentUrl = buildBankRedirectUrl(
    { paymentReference: created.payment_reference, amountInr: created.amount },
    config,
  );
  res.json({
    status: created.status,
    paymentStatus: created.payment_status,
    reference: created.registration_reference,
    paymentReference: created.payment_reference,
    teamName: created.team_name,
    size: created.team_size,
    amount: created.amount,
    paymentUrl,
  });
}

export async function readPaymentStatus(req: Request, res: Response, stores: readonly PdfStore[]) {
  const key = parseKey(req);
  const order = await lookup(key);
  const current =
    order.paid_at && order.reserved_id && !order.file_id
      ? await reconcileStorage(order, resolveStore(stores, order))
      : order;
  res.json(summary(current));
}

export function createCanonicalPaymentRouter(
  primary: PdfStore,
  previous: readonly PdfStore[] = [],
  options: { paymentEnabled?: boolean } = {},
) {
  const stores = [primary, ...previous];
  if (primary.provider !== 'drive') throw Error('Drive required');
  const paymentEnabled = () => options.paymentEnabled ?? isRealPaymentEnabled(loadBankGatewayConfig());
  const router = Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const origin = req.get('origin');
    if (!freshSchema() || (origin && !getEnv().corsOrigins.includes(origin))) {
      res.sendStatus(403);
      return;
    }
    next();
  });
  router.post('/initiate', async (req, res) => {
    const origin = req.get('origin');
    if (!origin || !getEnv().corsOrigins.includes(origin)) {
      res.sendStatus(403);
      return;
    }
    if (!paymentEnabled()) {
      res.status(503).json({
        integration: 'pending',
        error: 'Payment gateway integration is currently pending. Online payments will be available soon.',
      });
      return;
    }
    try {
      await initiatePaymentOrder(req, res, primary.target);
    } catch {
      res.status(409).json({
        error: 'Unable to initiate payment. Check registration availability and your details.',
      });
    }
  });
  router.get('/status', async (req, res) => {
    try {
      await readPaymentStatus(req, res, stores);
    } catch {
      res.status(409).json({
        error: 'Unable to verify payment status. Check your session or resume your existing order.',
      });
    }
  });
  return router;
}

// Only the server selects a target for new orders. Register previous targets for recovery.
export function createPdfRouter(
  primary: PdfStore,
  previous: readonly PdfStore[] = [],
  options: { paymentEnabled?: boolean } = {},
) {
  const stores = [primary, ...previous];
  if (primary.provider !== 'drive') throw Error('Drive required');
  const paymentEnabled = () => options.paymentEnabled ?? isRealPaymentEnabled(loadBankGatewayConfig());
  const pdfRouter = Router();
  pdfRouter.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (!freshSchema() || !getEnv().corsOrigins.includes(req.get('origin') ?? '')) {
      res.sendStatus(403);
      return;
    }
    next();
  });
  pdfRouter.post('/admin', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
    try {
      const { action, id, password } = z
        .object({
          action: z.enum(['inventory', 'list', 'view', 'recover', 'finish']),
          id: z.string().uuid().optional(),
          password: z.string().optional(),
        })
        .parse(req.body);
      if (action === 'inventory') {
        const remaining = z
          .number()
          .int()
          .nonnegative()
          .parse(await rpc('pdf_unused_count', { p_target: primary.target }));
        res.json({ remaining, low: remaining <= 20, optimized: Boolean(primary.putBound) });
        return;
      }
      if (action === 'list') {
        const rows = [];
        for (;;) {
          const { data, error } = await db()
            .from('pdf_orders')
            .select(
              'team_id,reference,amount,paid_at,completed_at,attempted_at,file_id,teams!inner(team_name,registration_reference)',
            )
            .order('created_at', { ascending: false })
            .order('team_id')
            .range(rows.length, rows.length + 499);
          if (error || !data) throw Error();
          if (!data.length) break;
          rows.push(...data);
        }
        res.json(rows.map((row) => ({ ...row, file_id: Boolean(row.file_id) })));
        return;
      }
      const { data: o, error } = await db()
        .from('pdf_orders')
        .select('*,teams!inner(team_size,registration_reference,team_name)')
        .eq('team_id', id!)
        .single();
      if (error || !o) throw Error();
      if (
        action !== 'view' &&
        (!password || !(await verifyAdminStepUpPassword(req.admin!.email, password, req.admin!.id)))
      )
        throw new AuthFailure(403, 'password', 'Incorrect administrator password.');
      const audit = await db()
        .from('admin_audit_logs')
        .insert({
          actor_id: req.admin!.id,
          actor_email: req.admin!.email,
          action: 'pdf.' + action,
          target_type: 'teams',
          target_id: id,
        });
      if (audit.error) throw Error();
      if (!o.paid_at) throw Error();
      if (action === 'view') {
        if (!o.file_id || !o.digest) throw Error();
        const bytes = await resolveStore(stores, o).read(identity(o), o.file_id, o.digest);
        if (o.storage_bytes != null && o.storage_bytes !== bytes.length) throw Error();
        res.type('application/pdf').send(bytes);
        return;
      }
      if (o.completed_at) throw Error();
      if (action === 'finish' && o.file_id) {
        await finish(o);
        res.json({ ok: true });
        return;
      }
      if (action !== 'recover') throw Error();
      const key = secret();
      const result = await db()
        .from('pdf_orders')
        .update({ session_hash: hash(key) })
        .eq('session_hash', o.session_hash)
        .is('completed_at', null)
        .select('team_id')
        .single();
      if (result.error) throw Error();
      res.json({ key });
    } catch (error) {
      if (error instanceof AuthFailure) {
        next(error);
        return;
      }
      res.status(409).json({ error: 'Unable to complete admin action.' });
    }
  });
  pdfRouter.post('/:action', async (req, res) => {
    try {
      const action = z
        .enum(['pay', 'retry', 'cancel', 'status', 'upload', 'finish'])
        .parse(req.params.action);
      if (['pay', 'retry', 'cancel'].includes(action) && !paymentEnabled()) {
        res.sendStatus(404);
        return;
      }
      const key = parseKey(req);
      if (action === 'pay') {
        await initiatePaymentOrder(req, res, primary.target);
        return;
      }
      if (action === 'retry') {
        const newRef = generatePaymentReference();
        const retried = (await rpc('pdf_retry_payment', {
          p_hash: key,
          p_new_payment_ref: newRef,
        })) as {
          payment_reference: string;
          amount: number;
          team_size: number;
          registration_reference: string;
          team_name: string;
          payment_status: string;
          attempt: number;
          status: string;
        };
        const config = loadBankGatewayConfig();
        const paymentUrl = buildBankRedirectUrl(
          { paymentReference: retried.payment_reference, amountInr: retried.amount },
          config,
        );
        res.json({
          status: retried.status,
          paymentStatus: retried.payment_status,
          reference: retried.registration_reference,
          paymentReference: retried.payment_reference,
          teamName: retried.team_name,
          size: retried.team_size,
          amount: retried.amount,
          attempt: retried.attempt,
          paymentUrl,
        });
        return;
      }
      if (action === 'cancel') {
        await rpc('pdf_cancel_order', { p_hash: key });
        res.json({ status: 'cancelled', paymentStatus: 'cancelled' });
        return;
      }
      if (action === 'status') {
        await readPaymentStatus(req, res, stores);
        return;
      }
      const order = await lookup(key);
      if (action === 'upload') {
        await upload(req, res, order, resolveStore(stores, order));
        return;
      }
      if (action === 'finish') {
        res.json(await finish(order));
        return;
      }
    } catch {
      res.status(409).json({
        error:
          'Unable to confirm this step. Check registration availability or resume your existing payment.',
      });
    }
  });

  return pdfRouter;
}
