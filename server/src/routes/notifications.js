import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { ah } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', ah(async (req, res) => {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.notification.count({ where: { userId: req.user.id, readAt: null } }),
  ]);
  res.json({
    unread,
    notifications: items.map((n) => ({ id: n.id, type: n.type, params: n.params, link: n.link, readAt: n.readAt, createdAt: n.createdAt })),
  });
}));

router.post('/read-all', ah(async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ ok: true });
}));

router.post('/:id/read', ah(async (req, res) => {
  // Scoped by userId so a user can never touch another user's notification.
  await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: { readAt: new Date() } });
  res.json({ ok: true });
}));

export default router;
