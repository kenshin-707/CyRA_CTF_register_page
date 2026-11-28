import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sendResendEmail } from '../email/resendClient.js';
import { buildAcknowledgementEmail } from '../email/templates.js';

export const emailsRouter = Router();

/**
 * Public post-registration acknowledgement trigger.
 * Validates against the database record (never trusts client-supplied totals or emails).
 */
emailsRouter.post('/acknowledgement', async (req, res, next) => {
  try {
    const body = z
      .object({
        teamId: z.string().uuid(),
        registrationReference: z.string().min(6),
      })
      .parse(req.body);

    const supabase = getSupabaseAdmin();
    const { data: team, error } = await supabase
      .from('teams')
      .select(
        'id, registration_reference, team_name, team_category, team_size, expected_amount_inr, leader_name, leader_email, transaction_id'
      )
      .eq('id', body.teamId)
      .eq('registration_reference', body.registrationReference)
      .single();

    if (error || !team) {
      res.status(404).json({ error: 'Matching registration not found' });
      return;
    }

    const content = buildAcknowledgementEmail({
      registrationReference: team.registration_reference,
      teamName: team.team_name,
      teamCategory: team.team_category,
      teamSize: team.team_size,
      expectedAmountInr: team.expected_amount_inr,
      leaderName: team.leader_name,
      transactionId: team.transaction_id,
    });

    const result = await sendResendEmail({
      to: team.leader_email,
      content,
      idempotencyKey: `cyra-ack-${team.id}`,
    });

    if (!result.success) {
      res.status(502).json({ sent: false, error: result.error });
      return;
    }

    res.json({ sent: true, messageId: result.messageId });
  } catch (err) {
    next(err);
  }
});
