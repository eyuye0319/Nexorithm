import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { app, H, PASSWORD, resetDb, lastCode, login, prisma, request, testOutbox } from './helpers.js';
import { config } from '../src/config/env.js';

before(resetDb);
after(() => prisma.$disconnect());

describe('Authentication', () => {
  test('survivor registration creates a SURVIVOR account (never an admin)', async () => {
    const r = await request(app).post('/api/auth/register').set(H).send({
      email: 'new@test.local', password: 'A-strong-pass-1', preferredLanguage: 'am', acceptPrivacy: true, role: 'SUPER_ADMIN',
    });
    assert.equal(r.status, 201);
    const u = await prisma.user.findUnique({ where: { email: 'new@test.local' }, include: { survivorProfile: true } });
    assert.equal(u.role, 'SURVIVOR');
    assert.equal(u.preferredLanguage, 'am');
    assert.ok(u.passwordHash.startsWith('$argon2id$'), 'password hashed with argon2id');
    assert.ok(u.survivorProfile.termsAcceptedAt);
  });

  test('registration requires privacy consent and a 12+ char password', async () => {
    const r = await request(app).post('/api/auth/register').set(H).send({ email: 'x@test.local', password: 'short', acceptPrivacy: false });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'validation_failed');
  });

  test('weak passwords are rejected: each missing character type, spaces, too short', async () => {
    const weak = [
      'alllowercase-123', // no uppercase
      'ALLUPPERCASE-123', // no lowercase
      'NoNumbersHere-!!', // no number
      'NoSpecialChar123', // no special character
      'Has Space-Pass1!', // contains a space
      'Sh0rt-Pass!', // 11 characters
    ];
    for (const password of weak) {
      const r = await request(app).post('/api/auth/register').set(H).send({ email: 'weak@test.local', password, acceptPrivacy: true });
      assert.equal(r.status, 400, `expected "${password}" to be rejected`);
      assert.equal(r.body.error, 'validation_failed');
    }
    const ok = await request(app).post('/api/auth/register').set(H).send({ email: 'strong@test.local', password: 'Str0ng-Pass-2026!', acceptPrivacy: true });
    assert.equal(ok.status, 201);
  });

  test('duplicate registration is enumeration-safe (same 201 response)', async () => {
    const r = await request(app).post('/api/auth/register').set(H).send({ email: 'a@test.local', password: 'Another-pass-99', acceptPrivacy: true });
    assert.equal(r.status, 201);
  });

  test('login: password step emails an 8-char code and does NOT return it', async () => {
    const r = await request(app).post('/api/auth/login').set(H).send({ email: 'a@test.local', password: PASSWORD });
    assert.equal(r.status, 200);
    assert.ok(r.body.challengeId);
    const code = lastCode('a@test.local');
    assert.ok(!JSON.stringify(r.body).includes(code), 'code is not in the API response');
    assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    const mail = testOutbox.at(-1);
    assert.doesNotMatch(mail.subject + mail.text, /SafeHer|Kelela|violence|GBV|report/i, 'email wording is neutral');
    const stored = await prisma.loginChallenge.findUnique({ where: { id: r.body.challengeId } });
    assert.notEqual(stored.codeHash, code, 'code stored hashed');
  });

  test('verification codes are random (no repeats across 30 logins)', async () => {
    const codes = new Set();
    for (let i = 0; i < 30; i++) {
      await request(app).post('/api/auth/login').set(H).send({ email: 'b@test.local', password: PASSWORD });
      codes.add(lastCode('b@test.local'));
    }
    assert.equal(codes.size, 30);
  });

  test('valid code logs in with an httpOnly SameSite=Strict cookie; code is single-use', async () => {
    const r1 = await request(app).post('/api/auth/login').set(H).send({ email: 'a@test.local', password: PASSWORD });
    const code = lastCode('a@test.local');
    const r2 = await request(app).post('/api/auth/verify').set(H).send({ challengeId: r1.body.challengeId, code });
    assert.equal(r2.status, 200);
    assert.equal(r2.body.user.role, 'SURVIVOR');
    const cookie = r2.headers['set-cookie'][0];
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    const reuse = await request(app).post('/api/auth/verify').set(H).send({ challengeId: r1.body.challengeId, code });
    assert.equal(reuse.status, 401);
  });

  test('invalid password is rejected with a generic message', async () => {
    const r = await request(app).post('/api/auth/login').set(H).send({ email: 'a@test.local', password: 'wrong-password' });
    assert.equal(r.status, 401);
    assert.equal(r.body.error, 'invalid_credentials');
    const unknown = await request(app).post('/api/auth/login').set(H).send({ email: 'nobody@test.local', password: 'wrong-password' });
    assert.equal(unknown.body.error, 'invalid_credentials', 'same error for unknown email');
  });

  test('wrong code is rejected', async () => {
    const r1 = await request(app).post('/api/auth/login').set(H).send({ email: 'a@test.local', password: PASSWORD });
    const r2 = await request(app).post('/api/auth/verify').set(H).send({ challengeId: r1.body.challengeId, code: 'AAAAAAAA' });
    assert.equal(r2.status, 401);
    assert.equal(r2.body.error, 'invalid_code');
  });

  test('expired code is rejected', async () => {
    const r1 = await request(app).post('/api/auth/login').set(H).send({ email: 'a@test.local', password: PASSWORD });
    const code = lastCode('a@test.local');
    await prisma.loginChallenge.update({ where: { id: r1.body.challengeId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const r2 = await request(app).post('/api/auth/verify').set(H).send({ challengeId: r1.body.challengeId, code });
    assert.equal(r2.status, 401);
    assert.equal(r2.body.error, 'code_expired');
  });

  test('account locks after 5 failed passwords', async () => {
    for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').set(H).send({ email: 'psych@test.local', password: 'bad-password' });
    const r = await request(app).post('/api/auth/login').set(H).send({ email: 'psych@test.local', password: PASSWORD });
    assert.equal(r.body.error, 'account_locked');
    await prisma.user.update({ where: { email: 'psych@test.local' }, data: { lockedUntil: null, failedLoginCount: 0 } });
  });

  test('unauthenticated access to protected routes is rejected', async () => {
    assert.equal((await request(app).get('/api/auth/me')).status, 401);
    assert.equal((await request(app).get('/api/admin/stats')).status, 401);
    assert.equal((await request(app).get('/api/reports/mine')).status, 401);
  });

  test('CSRF: state-changing request without the custom header is rejected', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'a@test.local', password: PASSWORD });
    assert.equal(r.status, 403);
    assert.equal(r.body.error, 'csrf_header_missing');
  });

  test('logout revokes the server-side session', async () => {
    const agent = await login('b@test.local');
    assert.equal((await agent.get('/api/auth/me')).status, 200);
    assert.equal((await agent.post('/api/auth/logout').set(H)).status, 200);
    const revoked = await prisma.session.count({ where: { user: { email: 'b@test.local' }, revokedAt: { not: null } } });
    assert.ok(revoked >= 1);
  });

  test('suspended administrator is logged out and cannot log in', async () => {
    const legal2 = await login('legal2@test.local');
    const sa = await login('super@test.local');
    const u = await prisma.user.findUnique({ where: { email: 'legal2@test.local' } });
    const r = await sa.patch(`/api/admin/users/${u.id}/status`).set(H).send({ status: 'SUSPENDED', reason: 'test suspension' });
    assert.equal(r.status, 200);
    assert.equal((await legal2.get('/api/auth/me')).status, 401);
    const again = await request(app).post('/api/auth/login').set(H).send({ email: 'legal2@test.local', password: PASSWORD });
    assert.equal(again.body.error, 'account_inactive');
    await prisma.user.update({ where: { id: u.id }, data: { status: 'ACTIVE' } });
  });

  test('password reset: token works once and revokes sessions', async () => {
    await request(app).post('/api/auth/password/forgot').set(H).send({ email: 'b@test.local' });
    const mail = [...testOutbox].reverse().find((m) => m.to === 'b@test.local' && m.text.includes('reset-password'));
    const token = mail.text.match(/token=([\w-]+)/)[1];
    const r = await request(app).post('/api/auth/password/reset').set(H).send({ token, password: 'Brand-new-pass-1' });
    assert.equal(r.status, 200);
    const again = await request(app).post('/api/auth/password/reset').set(H).send({ token, password: 'Brand-new-pass-2' });
    assert.equal(again.status, 400);
    await login('b@test.local', 'Brand-new-pass-1');
  });

  test('admins cannot be created through public registration and Super Admin cannot create another Super Admin', async () => {
    const sa = await login('super@test.local');
    const r = await sa.post('/api/admin/users').set(H).send({ email: 'evil@test.local', fullName: 'X Y', role: 'SUPER_ADMIN' });
    assert.equal(r.status, 400);
    const ok = await sa.post('/api/admin/users').set(H).send({ email: 'newlegal@test.local', fullName: 'New Legal', role: 'LEGAL_ADMIN' });
    assert.equal(ok.status, 201);
    assert.ok(testOutbox.some((m) => m.to === 'newlegal@test.local' && m.text.includes('reset-password')), 'setup link emailed');
  });

  test('audit log records logins and failures', async () => {
    assert.ok(await prisma.auditLog.count({ where: { action: 'auth.login', success: true } }) > 0);
    assert.ok(await prisma.auditLog.count({ where: { action: 'auth.login_failed', success: false } }) > 0);
  });
});

describe('Demo setting: Super Admin without the emailed code', () => {
  test('when enabled, only the Super Admin skips the code; every other role still needs it', async () => {
    config.superAdminSkipCode = true;
    try {
      const sa = await request(app).post('/api/auth/login').set(H).send({ email: 'super@test.local', password: PASSWORD });
      assert.equal(sa.status, 200);
      assert.equal(sa.body.user.role, 'SUPER_ADMIN');
      assert.equal(sa.body.challengeId, undefined);
      assert.ok(String(sa.headers['set-cookie']).includes('sh_session'));
      const wrong = await request(app).post('/api/auth/login').set(H).send({ email: 'super@test.local', password: 'Wrong-Password-1!' });
      assert.equal(wrong.status, 401);
      for (const email of ['legal@test.local', 'medical@test.local', 'psych@test.local', 'a@test.local']) {
        const r = await request(app).post('/api/auth/login').set(H).send({ email, password: PASSWORD });
        assert.equal(r.status, 200);
        assert.ok(r.body.challengeId, `${email} must still get a code`);
        assert.equal(r.body.user, undefined);
      }
    } finally { config.superAdminSkipCode = false; }
  });
});
