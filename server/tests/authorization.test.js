// End-to-end survivor journey + role/object-level authorization boundaries.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { app, H, PNG, resetDb, login, prisma, request, reportPayload, submitReport } from './helpers.js';

let users; let sa; let legal; let legal2; let medical; let psych; let survA; let survB;
let incidentId; let ref; let legalAssignment; let medAssignment; let evidenceId;

before(async () => {
  ({ users } = await resetDb());
  [sa, legal, legal2, medical, psych, survA, survB] = await Promise.all(
    ['super@test.local', 'legal@test.local', 'legal2@test.local', 'medical@test.local', 'psych@test.local', 'a@test.local', 'b@test.local'].map((e) => login(e)),
  );
  // Survivor A reports (legal + healthcare requested; consents to share details with legal only).
  const r = await submitReport(survA, reportPayload({
    linkToAccount: true, anonymous: false,
    contact: { name: 'Hana (fictional)', method: 'phone', value: '+251900000000', safeToContact: true },
    location: { latitude: 8.54, longitude: 39.27, accuracy: 20 },
    consent: { process: true, shareLegal: true, shareHealthcare: false, contact: true, location: true },
  }), [{ buffer: PNG, name: 'evidence.png', type: 'image/png' }]);
  assert.equal(r.status, 201);
  incidentId = r.body.id;
  ref = r.body.referenceNumber;
  evidenceId = (await prisma.incidentEvidence.findFirst({ where: { incidentId } })).id;
});
after(() => prisma.$disconnect());

describe('Super Admin coordination workflow', () => {
  test('Super Admin sees full case incl. contact and shared location; viewing marks it received', async () => {
    const r = await sa.get(`/api/admin/cases/${incidentId}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.case.contact.contactValue, '+251900000000');
    assert.equal(r.body.case.sharedLocation.latitude, 8.54);
    assert.equal(r.body.case.status, 'RECEIVED');
    assert.equal(r.body.case.trackingCodeHash, undefined);
    assert.ok(await prisma.auditLog.count({ where: { action: 'case.viewed', entityId: incidentId } }) > 0);
  });

  test('cannot assign a department the survivor did not request', async () => {
    const r = await sa.post(`/api/admin/cases/${incidentId}/assignments`).set(H).send({ department: 'PSYCHOLOGICAL', assignedAdminId: users.psych.id, sharedSummary: 'Should be refused by policy.' });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'support_not_requested');
  });

  test('cannot assign to an admin of another department', async () => {
    const r = await sa.post(`/api/admin/cases/${incidentId}/assignments`).set(H).send({ department: 'LEGAL', assignedAdminId: users.medical.id, sharedSummary: 'Legal summary for the case.' });
    assert.equal(r.body.error, 'invalid_assignee');
  });

  test('evidence access needs a documented purpose and survivor consent', async () => {
    const noPurpose = await sa.post(`/api/admin/cases/${incidentId}/assignments`).set(H).send({ department: 'LEGAL', assignedAdminId: users.legal.id, sharedSummary: 'Legal summary for the case.', evidenceAccess: true });
    assert.equal(noPurpose.status, 400);
    const noConsent = await sa.post(`/api/admin/cases/${incidentId}/assignments`).set(H).send({ department: 'HEALTHCARE', assignedAdminId: users.medical.id, sharedSummary: 'Healthcare summary for case.', evidenceAccess: true, evidencePurpose: 'Document injuries for care' });
    assert.equal(noConsent.body.error, 'no_consent_for_evidence');
  });

  test('assign legal (with evidence grant) and healthcare (without)', async () => {
    const l = await sa.post(`/api/admin/cases/${incidentId}/assignments`).set(H).send({ department: 'LEGAL', assignedAdminId: users.legal.id, sharedSummary: 'Repeated harassment near market; survivor wants legal options.', evidenceAccess: true, evidencePurpose: 'Assess evidence for possible complaint' });
    assert.equal(l.status, 201, JSON.stringify(l.body));
    legalAssignment = l.body.assignment.id;
    const m = await sa.post(`/api/admin/cases/${incidentId}/assignments`).set(H).send({ department: 'HEALTHCARE', assignedAdminId: users.medical.id, sharedSummary: 'Survivor requests a health check after the incident.' });
    assert.equal(m.status, 201);
    medAssignment = m.body.assignment.id;
  });
});

describe('Department boundaries', () => {
  test('Legal admin sees the case scoped: narrative (consented) but no identity, contact or GPS', async () => {
    const r = await legal.get(`/api/department/cases/${incidentId}`);
    assert.equal(r.status, 200);
    const body = JSON.stringify(r.body);
    assert.ok(r.body.case.description.includes('harassed'));
    assert.ok(!body.includes('+251900000000'), 'no contact value');
    assert.ok(!body.includes('Hana'), 'no name');
    assert.ok(!body.includes('39.27'), 'no GPS');
  });

  test('Healthcare admin: no narrative because survivor did not consent to share with healthcare', async () => {
    const r = await medical.get(`/api/department/cases/${incidentId}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.case.description, null);
    assert.equal(r.body.case.assignment.sharedSummary, 'Survivor requests a health check after the incident.');
  });

  test('Psychological admin (not assigned) cannot access the case — 404, audited', async () => {
    const r = await psych.get(`/api/department/cases/${incidentId}`);
    assert.equal(r.status, 404);
    assert.ok(await prisma.auditLog.count({ where: { action: 'incident.access_denied', actorId: users.psych.id, success: false } }) > 0);
  });

  test('Unassigned admin of the SAME department cannot access the case', async () => {
    const r = await legal2.get(`/api/department/cases/${incidentId}`);
    assert.equal(r.status, 404);
    const list = await legal2.get('/api/department/cases');
    assert.equal(list.body.cases.length, 0);
  });

  test('Department notes are separated: legal notes invisible to healthcare and vice versa', async () => {
    await legal.post(`/api/department/assignments/${legalAssignment}/notes`).set(H).send({ content: 'LEGAL-ONLY-NOTE' });
    await medical.post(`/api/department/assignments/${medAssignment}/notes`).set(H).send({ content: 'MEDICAL-ONLY-NOTE' });
    const med = await medical.get(`/api/department/cases/${incidentId}`);
    assert.ok(!JSON.stringify(med.body).includes('LEGAL-ONLY-NOTE'), 'medical admin cannot see legal notes');
    const leg = await legal.get(`/api/department/cases/${incidentId}`);
    assert.ok(!JSON.stringify(leg.body).includes('MEDICAL-ONLY-NOTE'), 'legal admin cannot see medical records');
    const saView = await sa.get(`/api/admin/cases/${incidentId}`);
    assert.ok(!JSON.stringify(saView.body).includes('LEGAL-ONLY-NOTE'), 'coordinator does not see clinical/legal notes');
  });

  test('Admin cannot write notes or status on another admin’s assignment', async () => {
    assert.equal((await medical.post(`/api/department/assignments/${legalAssignment}/notes`).set(H).send({ content: 'x x' })).status, 404);
    assert.equal((await psych.patch(`/api/department/assignments/${medAssignment}/status`).set(H).send({ status: 'COMPLETED' })).status, 404);
  });

  test('Department admins cannot reach Super Admin endpoints', async () => {
    for (const agent of [legal, medical, psych]) {
      assert.equal((await agent.get('/api/admin/cases')).status, 403);
      assert.equal((await agent.get('/api/admin/audit')).status, 403);
      assert.equal((await agent.get(`/api/admin/cases/${incidentId}`)).status, 403);
    }
  });

  test('Any admin can raise a privacy concern; only Super Admin can list them', async () => {
    const r = await legal.post('/api/admin/privacy-incidents').set(H).send({ description: 'I believe a case was viewed without reason.' });
    assert.equal(r.status, 201);
    assert.equal((await legal.get('/api/admin/privacy-incidents')).status, 403);
    assert.equal((await sa.get('/api/admin/privacy-incidents')).body.incidents.length, 1);
  });
});

describe('Evidence protection', () => {
  test('there is no download/export endpoint', async () => {
    for (const p of [`/api/evidence/${evidenceId}`, `/api/evidence/${evidenceId}/download`, `/api/evidence/incident/${incidentId}/export`]) {
      const r = await sa.get(p);
      assert.ok([403, 404].includes(r.status), `${p} -> ${r.status}`);
    }
  });

  test('Legal admin with a grant can view via a short-lived single-use token (no-store, inline)', async () => {
    const tok = await legal.post(`/api/evidence/${evidenceId}/view-token`).set(H);
    assert.equal(tok.status, 200);
    const v = await legal.get(`/api/evidence/view/${tok.body.token}`);
    assert.equal(v.status, 200);
    assert.ok(Buffer.from(v.body).equals(PNG), 'decrypted bytes match original');
    assert.match(v.headers['cache-control'], /no-store/);
    assert.equal(v.headers['content-disposition'], 'inline');
    const reuse = await legal.get(`/api/evidence/view/${tok.body.token}`);
    assert.equal(reuse.status, 401, 'token is single-use');
    assert.ok(await prisma.auditLog.count({ where: { action: 'evidence.viewed', actorId: users.legal.id } }) === 1);
  });

  test('token cannot be used by another user', async () => {
    const tok = await legal.post(`/api/evidence/${evidenceId}/view-token`).set(H);
    assert.equal((await sa.get(`/api/evidence/view/${tok.body.token}`)).status, 401);
    assert.equal((await request(app).get(`/api/evidence/view/${tok.body.token}`)).status, 401);
  });

  test('Healthcare admin without grant, and survivors, cannot get evidence tokens', async () => {
    assert.equal((await medical.post(`/api/evidence/${evidenceId}/view-token`).set(H)).status, 404);
    assert.equal((await medical.get(`/api/evidence/incident/${incidentId}`)).body.access, 'not_granted');
    assert.equal((await survB.post(`/api/evidence/${evidenceId}/view-token`).set(H)).status, 403);
    assert.ok(await prisma.auditLog.count({ where: { action: 'evidence.access_denied', success: false } }) > 0);
  });

  test('revoking the grant removes access', async () => {
    await sa.patch(`/api/admin/assignments/${legalAssignment}`).set(H).send({ evidenceAccess: false });
    assert.equal((await legal.post(`/api/evidence/${evidenceId}/view-token`).set(H)).status, 404);
  });
});

describe('Survivor privacy and progress', () => {
  test('department status update notifies the survivor with no sensitive details', async () => {
    const r = await legal.patch(`/api/department/assignments/${legalAssignment}/status`).set(H).send({ status: 'IN_PROGRESS' });
    assert.equal(r.status, 200);
    const n = await survA.get('/api/notifications');
    const types = n.body.notifications.map((x) => x.type);
    for (const t of ['report_submitted', 'report_received', 'case_assigned', 'department_status_changed']) assert.ok(types.includes(t), t);
    assert.ok(!JSON.stringify(n.body).includes('harass'), 'no GBV details in notifications');
  });

  test('healthcare cannot use the legal-only UNDER_REVIEW stage', async () => {
    const r = await medical.patch(`/api/department/assignments/${medAssignment}/status`).set(H).send({ status: 'UNDER_REVIEW' });
    assert.equal(r.body.error, 'invalid_status_for_department');
  });

  test('survivor sees separate department progress without internal notes or summaries', async () => {
    const r = await survA.get(`/api/reports/mine/${incidentId}`);
    assert.equal(r.status, 200);
    const legalDept = r.body.report.departments.find((d) => d.department === 'LEGAL');
    assert.equal(legalDept.status, 'IN_PROGRESS');
    const s = JSON.stringify(r.body);
    assert.ok(!s.includes('LEGAL-ONLY-NOTE') && !s.includes('Repeated harassment near market'), 'no notes/summaries');
  });

  test("survivor cannot view another survivor's report or messages", async () => {
    assert.equal((await survB.get(`/api/reports/mine/${incidentId}`)).status, 404);
    assert.equal((await survB.get(`/api/messages/incident/${incidentId}`)).status, 404);
    assert.equal((await survB.get('/api/reports/mine')).body.reports.length, 0);
  });

  test('survivor <-> Super Admin messaging, with notification', async () => {
    await sa.post(`/api/messages/incident/${incidentId}`).set(H).send({ body: 'Could you share a safe time to call?', isInfoRequest: true });
    const msgs = await survA.get(`/api/messages/incident/${incidentId}`);
    assert.equal(msgs.body.messages.length, 1);
    assert.equal(msgs.body.messages[0].senderId, undefined, 'admin identity hidden from survivor');
    const reply = await survA.post(`/api/messages/incident/${incidentId}`).set(H).send({ body: 'After 5 pm is safe.' });
    assert.equal(reply.status, 201);
    const n = await survA.get('/api/notifications');
    assert.ok(n.body.notifications.some((x) => x.type === 'info_requested'));
  });

  test('department <-> coordinator channel is scoped to the assignment', async () => {
    assert.equal((await legal.post(`/api/messages/assignment/${legalAssignment}`).set(H).send({ body: 'Need witness info', isInfoRequest: true })).status, 201);
    assert.equal((await medical.get(`/api/messages/assignment/${legalAssignment}`)).status, 404);
    assert.equal((await sa.get(`/api/messages/assignment/${legalAssignment}`)).body.messages.length, 1);
  });

  test('audit logs are append-only at the database level', async () => {
    await assert.rejects(prisma.auditLog.deleteMany({}), /append-only/);
    await assert.rejects(prisma.auditLog.updateMany({ data: { action: 'tampered' } }), /append-only/);
  });

  test('closing the case notifies the survivor', async () => {
    await sa.patch(`/api/admin/cases/${incidentId}/status`).set(H).send({ status: 'CLOSED' });
    const r = await survA.get('/api/notifications');
    assert.ok(r.body.notifications.some((n) => n.type === 'case_closed' && n.params.ref === ref));
  });
});
