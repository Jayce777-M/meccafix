import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';

const {
  app,
  cleanMessages,
  isChatPayloadWithinLimits,
  cleanVehicleContext,
  cleanDiagnosisObject,
  formatDiagnosisReply,
  normalizeRepairEstimate,
} = await import('../server.js');

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('health endpoint reports that the API is available', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    service: 'MeccaFix API',
  });
});

test('root endpoint serves the MeccaFix status page', async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(await response.text(), /MeccaFix/);
});

test('AI endpoints reject requests without a bearer token', async () => {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'My car will not start.' }] }),
  });
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /sign in/i);
});

test('malformed JSON receives a 400 response', async () => {
  const response = await fetch(`${baseUrl}/api/repair-estimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"vehicle":',
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /invalid JSON/i);
});

test('cleanMessages keeps only supported messages and the latest 20', () => {
  const messages = [
    { role: 'system', content: 'discard me' },
    ...Array.from({ length: 21 }, (_, index) => ({
      role: 'user',
      content: `message ${index}`,
    })),
    { role: 'assistant', content: 42 },
  ];

  const cleaned = cleanMessages(messages);
  assert.equal(cleaned.length, 20);
  assert.equal(cleaned[0].content, 'message 1');
  assert.equal(cleaned.at(-1).content, 'message 20');
});

test('chat payload limits reject oversized individual or combined messages', () => {
  assert.equal(isChatPayloadWithinLimits([{ role: 'user', content: 'x'.repeat(6001) }]), false);
  assert.equal(
    isChatPayloadWithinLimits(Array.from({ length: 5 }, () => ({
      role: 'user',
      content: 'x'.repeat(5000),
    }))),
    false,
  );
  assert.equal(isChatPayloadWithinLimits([{ role: 'user', content: 'My car is making a noise.' }]), true);
});

test('cleanVehicleContext bounds and normalizes vehicle fields', () => {
  const vehicle = cleanVehicleContext({
    year: ' 2020 ',
    make: ' Honda ',
    model: ' Civic ',
    nickname: 'A'.repeat(100),
  });

  assert.equal(vehicle.year, '2020');
  assert.equal(vehicle.make, 'Honda');
  assert.equal(vehicle.model, 'Civic');
  assert.equal(vehicle.nickname.length, 80);
  assert.equal(cleanVehicleContext('{bad json'), null);
});

test('cleanDiagnosisObject constrains severity and structured arrays', () => {
  const diagnosis = cleanDiagnosisObject({
    problemSummary: '  Engine noise  ',
    severity: 'critical',
    possibleCauses: [
      { cause: 'Loose belt', reason: 'Squealing sound' },
      { cause: '', reason: 'discard' },
    ],
    recommendedNextSteps: ['Check safely', 7, 'Visit a mechanic'],
    followUpQuestions: ['When did it start?', 'Does it happen when cold?', 'Any warning lights?', 'Extra?'],
  });

  assert.equal(diagnosis.problemSummary, 'Engine noise');
  assert.equal(diagnosis.severity, 'UNKNOWN');
  assert.equal(diagnosis.possibleCauses.length, 1);
  assert.deepEqual(diagnosis.recommendedNextSteps, ['Check safely', 'Visit a mechanic']);
  assert.equal(diagnosis.followUpQuestions.length, 3);
});

test('formatDiagnosisReply includes key safety and next-step sections', () => {
  const reply = formatDiagnosisReply(cleanDiagnosisObject({
    problemSummary: 'Brake pedal feels soft.',
    severity: 'URGENT',
    safetyWarning: 'Do not drive the vehicle.',
    recommendedNextSteps: ['Stop driving and arrange professional inspection.'],
  }));

  assert.match(reply, /PROBLEM SUMMARY/);
  assert.match(reply, /URGENT/);
  assert.match(reply, /SAFETY WARNING/);
  assert.match(reply, /Stop driving/);
});


test('repair estimate totals are calculated from rounded parts and labour', async () => {
  const estimate = normalizeRepairEstimate({
    partsLow: 10.4,
    partsTypical: 20,
    partsHigh: 30,
    laborLow: 5,
    laborTypical: 10.6,
    laborHigh: 15,
    // Model-supplied totals are deliberately inconsistent and must be ignored.
    totalLow: 9999,
    totalTypical: 9999,
    totalHigh: 9999,
    assumptions: ['  Includes typical replacement parts  '],
  });

  assert.equal(estimate.partsLow, 10);
  assert.equal(estimate.laborTypical, 11);
  assert.equal(estimate.totalLow, 15);
  assert.equal(estimate.totalTypical, 31);
  assert.equal(estimate.totalHigh, 45);
  assert.deepEqual(estimate.assumptions, ['  Includes typical replacement parts  ']);
});

test('repair estimate rejects missing, negative, or non-numeric component costs', () => {
  assert.throws(() => normalizeRepairEstimate(null), /invalid repair estimate/i);
  assert.throws(() => normalizeRepairEstimate({
    partsLow: -1,
    partsTypical: 10,
    partsHigh: 20,
    laborLow: 1,
    laborTypical: 2,
    laborHigh: 3,
  }), /partsLow/);
  assert.throws(() => normalizeRepairEstimate({
    partsLow: 1,
    partsTypical: 'not a number',
    partsHigh: 20,
    laborLow: 1,
    laborTypical: 2,
    laborHigh: 3,
  }), /partsTypical/);
});
