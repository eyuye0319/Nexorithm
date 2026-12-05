import { createApp } from './app.js';
import { config } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { purgeExpiredConversations } from './services/ai/chatService.js';
import { providerName } from './services/ai/provider.js';

const app = createApp();

async function retentionJob() {
  try {
    const n = await purgeExpiredConversations();
    await prisma.loginChallenge.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 86_400_000) } } });
    await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
    if (n) console.log(`[retention] purged ${n} expired AI conversations`);
  } catch (e) {
    console.error('[retention] failed', e.message);
  }
}

const server = app.listen(config.port, () => {
  console.log(`Kelela API listening on http://localhost:${config.port} (${config.env}) — AI provider: ${providerName()}`);
  retentionJob();
  setInterval(retentionJob, 3600_000).unref();
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => prisma.$disconnect().then(() => process.exit(0))));
}
