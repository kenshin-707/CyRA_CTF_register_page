import { Router, type Response } from 'express';
import { z } from 'zod';
import { readPublicEvent } from '../services/publicEvent.js';
import { checkRegistrationAvailability } from '../services/registrationService.js';

export const publicRouter = Router();
function unavailable(res: Response) {
  res
    .status(503)
    .set('Retry-After', '1')
    .json({ error: 'Service temporarily unavailable. Please retry.' });
}
publicRouter.get(['/stats', '/timeline'], async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const revision = z.coerce
    .number()
    .int()
    .nonnegative()
    .max(Date.now() + 60000)
    .safeParse(req.query.revision ?? 0);
  if (!revision.success) {
    res.sendStatus(400);
    return;
  }
  try {
    const snapshot = await readPublicEvent(revision.data);
    res.json(
      req.path === '/timeline'
        ? {
            events: snapshot.schedule.timeline_events,
            award_venue: snapshot.event.award_venue,
            updated_at: snapshot.schedule.timeline_updated_at ?? null,
          }
        : snapshot,
    );
  } catch {
    unavailable(res);
  }
});

publicRouter.post('/check-availability', async (req, res, next) => {
  try {
    const body = z
      .object({
        teamName: z.string().max(120).optional(),
        usernames: z.array(z.string().max(254)).max(4).optional(),
        emails: z.array(z.string().max(254)).max(4).optional(),
      })
      .strict()
      .refine(
        (v) => Boolean(v.teamName?.trim() || v.usernames?.length || v.emails?.length),
        'Enter a value to check',
      )
      .parse(req.body ?? {});

    const result = await checkRegistrationAvailability(body);
    res.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) next(err);
    else unavailable(res);
  }
});
