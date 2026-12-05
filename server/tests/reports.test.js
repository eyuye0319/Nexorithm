import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, H, PNG, resetDb, login, prisma, request, reportPayload, submitReport } from './helpers.js';

before(resetDb);
after(() => prisma.$disconnect());

describe('Reporting', () => {
  test('anonymous physical report with evidence: reference + tracking code, encrypted storage', async () => {
    const r = await submitReport(null, reportPayload(), [{ buffer: PNG, name: 'screen.png', type: 'image/png' }]);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.referenceNumber, /^SH-\d{4}-[A-Z0-9]{6}$/);
    assert.match(r.body.trackingCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    assert.equal(r.body.evidenceCount, 1);

    const inc = await prisma.incident.findUnique({ where: { id: r.body.id }, include: { evidence: true, contact: true, sharedLocation: true } });
    assert.equal(inc.reporterId, null);
    assert.equal(inc.isAnonymous, true);
    assert.equal(inc.contact, null);
    assert.equal(inc.sharedLocation, null, 'no location without consent');
    assert.notEqual(inc.trackingCodeHash, r.body.trackingCode);
    const file = await fs.readFile(path.resolve(process.env.EVIDENCE_DIR, inc.evidence[0].storageKey));
    assert.ok(!file.equals(PNG), 'evidence encrypted at rest');
    assert.notEqual(file.subarray(0, 8).toString('hex'), PNG.subarray(0, 8).toString('hex'));
  });

  test('online report linked to a survivor account', async () => {
    const a = await login('a@test.local');
    const r = await submitReport(a, reportPayload({
      type: 'ONLINE', category: 'blackmail', platform: 'Telegram', linkToAccount: true, anonymous: true,
      contact: { method: 'in_app', value: '', name: '', safeToContact: true },
      needs: { legal: false, healthcare: false, psychological: true, protection: false },
      consent: { process: true, sharePsych: true, contact: true },
    }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const mine = await a.get('/api/reports/mine');
    assert.equal(mine.body.reports.length, 1);
    assert.equal(mine.body.reports[0].type, 'ONLINE');
    assert.equal(mine.body.reports[0].needs.PSYCHOLOGICAL, true);
  });

  test('location permission granted: stored only with consent', async () => {
    const r = await submitReport(null, reportPayload({
      location: { latitude: 8.541, longitude: 39.268, accuracy: 25 },
      consent: { process: true, shareLegal: true, location: true },
    }));
    assert.equal(r.status, 201);
    const loc = await prisma.incidentLocation.findUnique({ where: { incidentId: r.body.id } });
    assert.equal(loc.latitude, 8.541);
  });

  test('location without consent is rejected; report without location succeeds (permission denied path)', async () => {
    const bad = await submitReport(null, reportPayload({ location: { latitude: 8.5, longitude: 39.2 }, consent: { process: true, location: false } }));
    assert.equal(bad.status, 400);
    const ok = await submitReport(null, reportPayload({ location: null }));
    assert.equal(ok.status, 201);
  });

  test('consent to process is required', async () => {
    const r = await submitReport(null, reportPayload({ consent: { process: false } }));
    assert.equal(r.status, 400);
  });

  test('file type is checked by content, not by the claimed MIME type', async () => {
    const fake = Buffer.from('<script>alert(1)</script>                ');
    const r = await submitReport(null, reportPayload(), [{ buffer: fake, name: 'photo.png', type: 'image/png' }]);
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'unsupported_file_type');
  });

  test('oversized file is rejected', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(16 * 1024 * 1024)]);
    const r = await submitReport(null, reportPayload(), [{ buffer: big, name: 'big.png', type: 'image/png' }]);
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'file_too_large');
  });

  test('anonymous tracking requires the correct code; messages work', async () => {
    const r = await submitReport(null, reportPayload());
    const { referenceNumber, trackingCode } = r.body;
    const bad = await request(app).post('/api/reports/track').set(H).send({ referenceNumber, trackingCode: 'AAAA-BBBB-CCCC' });
    assert.equal(bad.status, 404);
    const ok = await request(app).post('/api/reports/track').set(H).send({ referenceNumber, trackingCode });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.report.status, 'SUBMITTED');
    assert.ok(ok.body.notifications.some((n) => n.type === 'report_submitted'));
    assert.equal(ok.body.report.description, undefined, 'tracking view does not echo the narrative');
    const m = await request(app).post('/api/reports/track/messages').set(H).send({ referenceNumber, trackingCode, body: 'Hello coordinator' });
    assert.equal(m.status, 201);
  });

  test('Super Admin is notified of new reports', async () => {
    const sa = await prisma.user.findUnique({ where: { email: 'super@test.local' } });
    assert.ok(await prisma.notification.count({ where: { userId: sa.id, type: 'new_report' } }) > 0);
  });
});
