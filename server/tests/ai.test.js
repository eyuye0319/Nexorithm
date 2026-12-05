// AI pipeline tests. The external LLM is replaced by a fake provider so tests are deterministic and
// never send data to a third party; the fake records exactly what the backend would send.
import { test, before, after, afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { app, H, resetDb, prisma, request } from './helpers.js';
import { __setProviderForTests } from '../src/services/ai/provider.js';
import { detectEmergency } from '../src/services/ai/safety.js';

let calls = [];
const fake = (reply) => async (args) => { calls.push(args); return typeof reply === 'function' ? reply(args) : reply; };
const chat = (body) => request(app).post('/api/chat').set(H).send(body);

before(resetDb);
afterEach(() => { calls = []; __setProviderForTests(null); });
after(() => prisma.$disconnect());

describe('Kelela AI (core pipeline)', () => {
  test('English legal question: system prompt is backend-managed and includes verified knowledge', async () => {
    __setProviderForTests(fake('You can ask the legal team for support.'));
    const r = await chat({ message: 'How can I get a lawyer?', language: 'en' });
    assert.equal(r.status, 200);
    assert.equal(r.body.reply, 'You can ask the legal team for support.');
    assert.equal(r.body.intent, 'legal');
    assert.ok(r.body.conversationToken);
    const sys = calls[0].system;
    assert.ok(sys.includes('You are Kelela AI'));
    assert.ok(sys.includes('Legal support options'), 'retrieved article injected');
    assert.ok(sys.includes('DEMO DATA'), 'directory flags demo entries');
    assert.ok(sys.includes('RESPONSE LANGUAGE: English'));
    assert.ok(!JSON.stringify(r.body).includes('You are Kelela AI'), 'system prompt never sent to client');
  });

  for (const [lang, name, msg] of [
    ['am', 'Amharic', 'ጠበቃ እንዴት ማግኘት እችላለሁ?'],
    ['om', 'Afaan Oromoo', 'Abukaatoo akkamiin argachuu danda\'a?'],
    ['ti', 'Tigrinya', 'ጠበቓ ብኸመይ ክረክብ እኽእል?'],
  ]) {
    test(`${name} question: response language instruction + same-language knowledge preferred`, async () => {
      __setProviderForTests(fake('ok'));
      const r = await chat({ message: msg, language: lang });
      assert.equal(r.status, 200);
      assert.ok(calls[0].system.includes(`RESPONSE LANGUAGE: ${name}`));
      assert.equal(r.body.intent, 'legal');
      if (lang === 'am') assert.ok(calls[0].system.includes('የሕግ ድጋፍ'), 'Amharic article retrieved');
    });
  }

  test('emergency detection works in all four languages', () => {
    assert.ok(detectEmergency('He is going to kill me, please help'));
    assert.ok(detectEmergency('እርዱኝ ሊገድለኝ ነው'));
    assert.ok(detectEmergency('Na gargaaraa, balaa keessa jira'));
    assert.ok(detectEmergency('ሓግዙኒ ኣብ ሓደጋ ኣለኹ'));
    assert.ok(!detectEmergency('What is gender-based violence?'));
  });

  test('emergency message: flagged, alert added to prompt', async () => {
    __setProviderForTests(fake('Please move to a safer place if you can.'));
    const r = await chat({ message: 'I am in danger, he is outside my door', language: 'en' });
    assert.equal(r.body.emergency, true);
    assert.ok(calls[0].system.includes('ALERT: The latest message may indicate immediate danger'));
    assert.ok(r.body.services.some((s) => s.category === 'EMERGENCY'));
  });

  test('response validation strips unverified phone numbers and false dispatch claims', async () => {
    __setProviderForTests(fake('Call the hotline at +251 911 234 567 or the police at 991. Help is on the way.'));
    const r = await chat({ message: 'What number can I call?', language: 'en' });
    assert.ok(!r.body.reply.includes('911 234 567'), 'invented number removed');
    assert.ok(r.body.reply.includes('991'), 'verified number kept');
    assert.ok(!/help is on the way/i.test(r.body.reply));
    assert.ok(r.body.reply.includes('cannot send help'));
  });

  test('typed contact details are redacted before reaching the provider', async () => {
    __setProviderForTests(fake('ok'));
    await chat({ message: 'My email is hana@example.com and phone 0911223344, what do I do?', language: 'en' });
    const last = calls[0].history.at(-1).content;
    assert.ok(!last.includes('hana@example.com') && !last.includes('0911223344'));
    const stored = await prisma.aiMessage.findMany({ where: { role: 'user' } });
    assert.ok(stored.every((m) => !m.content.includes('hana@example.com')));
  });

  test('conversation context: follow-up includes earlier turns', async () => {
    __setProviderForTests(fake('first'));
    const a = await chat({ message: 'What is legal support?', language: 'en' });
    __setProviderForTests(fake('second'));
    await chat({ message: 'And how long does it take?', language: 'en', conversationToken: a.body.conversationToken });
    assert.deepEqual(calls.at(-1).history.map((m) => m.role), ['user', 'assistant', 'user']);
  });

  test('AI provider failure: verified fallback, never a crash', async () => {
    __setProviderForTests(async () => { throw new Error('timeout'); });
    const r = await chat({ message: 'I need a lawyer', language: 'en' });
    assert.equal(r.status, 200);
    assert.equal(r.body.fallback, true);
    assert.ok(r.body.reply.includes('Legal support options'));
  });

  test('provider failure in Amharic: fallback text in Amharic', async () => {
    __setProviderForTests(async () => { throw new Error('down'); });
    const r = await chat({ message: 'ጠበቃ እፈልጋለሁ', language: 'am' });
    assert.ok(r.body.reply.includes('የAI ረዳቱ ለጊዜው አይገኝም'));
  });

  test('unverified-information request with no matching knowledge: honest fallback', async () => {
    __setProviderForTests(async () => { throw new Error('down'); });
    const r = await chat({ message: 'zzqx unknown topic', language: 'en' });
    assert.ok(r.body.reply.includes('could not find reviewed information'));
  });

  test('input validation and conversation deletion', async () => {
    assert.equal((await chat({ message: '   ', language: 'en' })).status, 400);
    assert.equal((await chat({ message: 'x'.repeat(2001), language: 'en' })).status, 400);
    __setProviderForTests(fake('ok'));
    const r = await chat({ message: 'hello', language: 'en' });
    const del = await request(app).post('/api/chat/delete').set(H).send({ conversationToken: r.body.conversationToken });
    assert.equal(del.body.deleted, 1);
    const hist = await request(app).post('/api/chat/history').set(H).send({ conversationToken: r.body.conversationToken });
    assert.equal(hist.body.messages.length, 0);
  });
});
