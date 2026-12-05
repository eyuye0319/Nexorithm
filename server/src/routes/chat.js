import { Router } from 'express';
import { z } from 'zod';
import { ah, badRequest } from '../lib/errors.js';
import { optionalAuth } from '../middleware/auth.js';
import { chatLimiter } from '../middleware/rateLimits.js';
import { validate } from '../middleware/validate.js';
import { handleChat, deleteConversation, getHistory, ChatError } from '../services/ai/chatService.js';

const router = Router();

router.post('/', chatLimiter, optionalAuth, validate(z.object({
  message: z.string().max(2000),
  conversationToken: z.string().max(100).optional().nullable(),
  language: z.enum(['en', 'am', 'om', 'ti']).default('en'),
  // Optional, consented, one-off location used only to sort One-Stop Centers by distance.
  // It is never stored, logged, or sent to the AI provider.
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
})), ah(async (req, res) => {
  try {
    const out = await handleChat({
      message: req.body.message,
      token: req.body.conversationToken,
      language: req.body.language,
      userId: req.user?.id ?? null,
      location: req.body.location ?? null,
      city: req.body.city || null,
    });
    res.json(out);
  } catch (e) {
    if (e instanceof ChatError) throw badRequest(e.code);
    throw e;
  }
}));

// Token is sent in the body (not URL) so it does not end up in logs.
router.post('/history', validate(z.object({ conversationToken: z.string().max(100) })), ah(async (req, res) => {
  res.json({ messages: await getHistory(req.body.conversationToken) });
}));

router.post('/delete', validate(z.object({ conversationToken: z.string().max(100) })), ah(async (req, res) => {
  res.json({ deleted: await deleteConversation(req.body.conversationToken) });
}));

export default router;
