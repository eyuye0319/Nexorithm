import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { app, H, resetDb, login, prisma, request } from './helpers.js';

let sa;
before(async () => { await resetDb(); sa = await login('super@test.local'); });
after(() => prisma.$disconnect());

describe('Emergency assistance', () => {
  let em;
  test('anonymous request with consented location; Super Admin alerted', async () => {
    const r = await request(app).post('/api/emergency').set(H).send({
      assistanceType: 'safety', message: 'Not safe at home', contactMethod: 'phone', contactValue: '+251900000001',
      shareLocation: true, location: { latitude: 8.55, longitude: 39.28, accuracy: 30 },
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.emergency.status, 'SUBMITTED');
    assert.equal(r.body.emergency.locationShared, true);
    assert.equal(r.body.emergency.latitude, undefined, 'public view does not echo coordinates');
    em = r.body;
    const n = await sa.get('/api/notifications');
    assert.ok(n.body.notifications.some((x) => x.type === 'emergency_request'));
  });

  test('location is never stored without explicit consent', async () => {
    const r = await request(app).post('/api/emergency').set(H).send({ assistanceType: 'medical', shareLocation: false, location: { latitude: 1, longitude: 1 } });
    assert.equal(r.status, 400);
    const ok = await request(app).post('/api/emergency').set(H).send({ assistanceType: 'medical' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.emergency.locationShared, false);
  });

  test('Super Admin views (audited location access), assigns, survivor sees status + update', async () => {
    const list = await sa.get('/api/admin/emergencies');
    const item = list.body.emergencies.find((e) => e.referenceNumber === em.emergency.referenceNumber);
    const d = await sa.get(`/api/admin/emergencies/${item.id}`);
    assert.equal(d.body.emergency.latitude, 8.55);
    assert.equal(d.body.emergency.status, 'RECEIVED');
    assert.ok(await prisma.auditLog.count({ where: { action: 'emergency.location_viewed', entityId: item.id } }) === 1);

    const u = await sa.patch(`/api/admin/emergencies/${item.id}`).set(H).send({ status: 'ASSIGNED', assignedTeam: 'Protection partner (fictional)', survivorUpdate: 'A team has been asked to contact you.', coordinatorNote: 'internal only' });
    assert.equal(u.status, 200);
    const tr = await request(app).post('/api/emergency/track').set(H).send({ referenceNumber: em.emergency.referenceNumber, trackingCode: em.trackingCode });
    assert.equal(tr.body.emergency.status, 'ASSIGNED');
    assert.equal(tr.body.emergency.survivorUpdate, 'A team has been asked to contact you.');
    assert.ok(!JSON.stringify(tr.body).includes('internal only'), 'internal note hidden');
  });

  test('requester can cancel with the tracking code; wrong code rejected', async () => {
    const bad = await request(app).post('/api/emergency/track/cancel').set(H).send({ referenceNumber: em.emergency.referenceNumber, trackingCode: 'XXXX-XXXX-XXXX' });
    assert.equal(bad.status, 404);
    const ok = await request(app).post('/api/emergency/track/cancel').set(H).send({ referenceNumber: em.emergency.referenceNumber, trackingCode: em.trackingCode });
    assert.equal(ok.body.emergency.status, 'CANCELLED');
  });

  test('logged-in survivor sees own emergency requests and notifications', async () => {
    const a = await login('a@test.local');
    await a.post('/api/emergency').set(H).send({ assistanceType: 'psychological' });
    const mine = await a.get('/api/emergency/mine');
    assert.equal(mine.body.emergencies.length, 1);
    const n = await a.get('/api/notifications');
    assert.ok(n.body.notifications.some((x) => x.type === 'emergency_submitted'));
    const b = await login('b@test.local');
    assert.equal((await b.get('/api/emergency/mine')).body.emergencies.length, 0);
  });

  test('department admins cannot see emergency requests', async () => {
    const legal = await login('legal@test.local');
    assert.equal((await legal.get('/api/admin/emergencies')).status, 403);
  });
});

describe('Support directory', () => {
  test('nearby search sorts by distance and does not store coordinates', async () => {
    const before = await prisma.auditLog.count();
    const r = await request(app).get('/api/support/centers?lat=8.55&lng=39.28');
    assert.equal(r.status, 200);
    assert.equal(typeof r.body.centers[0].distanceKm, 'number');
    assert.ok(r.body.centers[0].distanceKm < 5);
    assert.equal(await prisma.auditLog.count(), before);
  });

  test('contact form works and validates', async () => {
    assert.equal((await request(app).post('/api/support/contact').set(H).send({ subject: 'Hi', body: 'Question about SafeHer' })).status, 201);
    assert.equal((await request(app).post('/api/support/contact').set(H).send({ subject: '', body: '' })).status, 400);
  });
});

describe('One-tap SOS: alert first, location and details afterwards', () => {
  test('alert with no details; location then details attached with the private code; admins notified', async () => {
    const r = await request(app).post('/api/emergency').set(H).send({ assistanceType: 'safety', contactMethod: 'none', shareLocation: false, location: null });
    assert.equal(r.status, 201);
    assert.equal(r.body.emergency.locationShared, false);
    const creds = { referenceNumber: r.body.emergency.referenceNumber, trackingCode: r.body.trackingCode };

    const loc = await request(app).post('/api/emergency/track/update').set(H).send({ ...creds, location: { latitude: 9.03, longitude: 38.74, accuracy: 25 } });
    assert.equal(loc.status, 200);
    assert.equal(loc.body.emergency.locationShared, true);
    const row = await prisma.emergencyRequest.findUnique({ where: { referenceNumber: creds.referenceNumber } });
    assert.equal(row.latitude, 9.03);
    assert.ok(row.locationSharedAt);

    const det = await request(app).post('/api/emergency/track/update').set(H).send({ ...creds, assistanceType: 'medical', message: 'I am hurt' });
    assert.equal(det.status, 200);
    const row2 = await prisma.emergencyRequest.findUnique({ where: { referenceNumber: creds.referenceNumber } });
    assert.equal(row2.assistanceType, 'medical');
    assert.equal(row2.message, 'I am hurt');

    const notes = await prisma.notification.findMany({ where: { audience: 'super_admins', type: { in: ['emergency_location', 'emergency_details'] } } });
    assert.ok(notes.some((n) => n.type === 'emergency_location') && notes.some((n) => n.type === 'emergency_details'));
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'emergency.location_shared' } }));
  });

  test('wrong code, empty update and closed alerts are refused', async () => {
    const r = await request(app).post('/api/emergency').set(H).send({ assistanceType: 'safety' });
    const creds = { referenceNumber: r.body.emergency.referenceNumber, trackingCode: r.body.trackingCode };
    const wrong = await request(app).post('/api/emergency/track/update').set(H).send({ ...creds, trackingCode: 'XXXX-XXXX-XXXX', location: { latitude: 1, longitude: 1 } });
    assert.equal(wrong.status, 404);
    assert.equal((await prisma.emergencyRequest.findUnique({ where: { referenceNumber: creds.referenceNumber } })).latitude, null);
    assert.equal((await request(app).post('/api/emergency/track/update').set(H).send(creds)).status, 400);
    await request(app).post('/api/emergency/track/cancel').set(H).send(creds);
    assert.equal((await request(app).post('/api/emergency/track/update').set(H).send({ ...creds, message: 'late' })).status, 400);
  });
});
