import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { ah } from '../../lib/errors.js';
import { requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireRole('SUPER_ADMIN'));

router.get('/stats', ah(async (_req, res) => {
  const [byStatus, byType, emergencies, openEmergencies, assignByDept, recent] = await Promise.all([
    prisma.incident.groupBy({ by: ['status'], _count: true }),
    prisma.incident.groupBy({ by: ['type'], _count: true }),
    prisma.emergencyRequest.count(),
    prisma.emergencyRequest.count({ where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } } }),
    prisma.caseAssignment.groupBy({ by: ['department', 'status'], _count: true }),
    prisma.auditLog.findMany({
      where: { action: { in: ['report.submitted', 'case.assigned', 'case.department_status_changed', 'emergency.created', 'case.status_changed'] } },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { id: true, action: true, entityType: true, entityId: true, actorRole: true, createdAt: true, context: true },
    }),
  ]);
  const s = Object.fromEntries(byStatus.map((g) => [g.status, g._count]));
  const total = byStatus.reduce((n, g) => n + g._count, 0);

  const departments = {};
  for (const g of assignByDept) {
    departments[g.department] ??= { total: 0, completed: 0, active: 0, byStatus: {} };
    const d = departments[g.department];
    d.total += g._count;
    d.byStatus[g.status] = g._count;
    if (g.status === 'COMPLETED') d.completed += g._count;
    else d.active += g._count;
  }
  // Performance: average days from assignment to completion per department.
  const completed = await prisma.caseAssignment.findMany({ where: { status: 'COMPLETED', completedAt: { not: null } }, select: { department: true, createdAt: true, completedAt: true } });
  for (const c of completed) {
    const d = departments[c.department];
    d.totalDays = (d.totalDays ?? 0) + (c.completedAt - c.createdAt) / 86_400_000;
  }
  for (const d of Object.values(departments)) {
    d.avgDaysToComplete = d.completed ? Number((d.totalDays / d.completed).toFixed(1)) : null;
    delete d.totalDays;
  }

  res.json({
    totals: {
      total,
      pending: (s.SUBMITTED ?? 0) + (s.RECEIVED ?? 0) + (s.UNDER_REVIEW ?? 0),
      active: s.IN_PROGRESS ?? 0,
      completed: s.CLOSED ?? 0,
      emergencies,
      openEmergencies,
    },
    byStatus: s,
    byType: Object.fromEntries(byType.map((g) => [g.type, g._count])),
    departments,
    recent,
  });
}));

export default router;
