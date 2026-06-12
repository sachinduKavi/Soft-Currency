'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { SoftCurrency, SoftCurrencyError } = require('../src/index.js');

const realFetch = global.fetch;
let fetchCalls;

function mockFetch(body, { ok = true, status = 200 } = {}) {
  global.fetch = async (url) => {
    fetchCalls.push(String(url));
    return { ok, status, json: async () => body };
  };
}

function successBody(rates) {
  return { result: 'success', conversion_rates: rates };
}

beforeEach(() => {
  fetchCalls = [];
});

afterEach(() => {
  global.fetch = realFetch;
});

test('constructor requires an API key', () => {
  assert.throws(() => new SoftCurrency(), SoftCurrencyError);
  assert.throws(() => new SoftCurrency('   '), SoftCurrencyError);
});

test('convert converts a single currency', async () => {
  mockFetch(successBody({ EUR: 0.9, GBP: 0.8 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  assert.equal(await sc.convert(100, 'USD', 'EUR'), 90);
});

test('convertMany converts to multiple currencies with one request', async () => {
  mockFetch(successBody({ EUR: 0.9, GBP: 0.8, JPY: 150 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  const result = await sc.convertMany(100, 'USD', ['EUR', 'GBP', 'JPY']);
  assert.deepEqual(result, { EUR: 90, GBP: 80, JPY: 15000 });
  assert.equal(fetchCalls.length, 1);
});

test('rates are cached within the TTL', async () => {
  mockFetch(successBody({ EUR: 0.9 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  await sc.convert(1, 'USD', 'EUR');
  await sc.convert(2, 'USD', 'EUR');
  assert.equal(fetchCalls.length, 1);
});

test('clearCache forces a refetch', async () => {
  mockFetch(successBody({ EUR: 0.9 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  await sc.convert(1, 'USD', 'EUR');
  sc.clearCache();
  await sc.convert(1, 'USD', 'EUR');
  assert.equal(fetchCalls.length, 2);
});

test('cacheTtlMs: 0 disables caching', async () => {
  mockFetch(successBody({ EUR: 0.9 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68', { cacheTtlMs: 0 });
  await sc.convert(1, 'USD', 'EUR');
  await sc.convert(1, 'USD', 'EUR');
  assert.equal(fetchCalls.length, 2);
});

test('currency codes are normalized to uppercase', async () => {
  mockFetch(successBody({ EUR: 0.9 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  assert.equal(await sc.convert(100, 'usd', 'eur'), 90);
  assert.ok(fetchCalls[0].endsWith('/latest/USD'));
});

test('invalid currency codes are rejected before any request', async () => {
  mockFetch(successBody({ EUR: 0.9 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  await assert.rejects(sc.convert(100, 'DOLLARS', 'EUR'), {
    code: 'invalid-argument',
  });
  await assert.rejects(sc.convertMany(100, 'USD', []), {
    code: 'invalid-argument',
  });
  await assert.rejects(sc.convert('100', 'USD', 'EUR'), {
    code: 'invalid-argument',
  });
  assert.equal(fetchCalls.length, 0);
});

test('unknown target currency throws unsupported-code', async () => {
  mockFetch(successBody({ EUR: 0.9 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  await assert.rejects(sc.convert(100, 'USD', 'XXX'), {
    code: 'unsupported-code',
  });
});

test('API error responses are surfaced with their error type', async () => {
  mockFetch(
    { result: 'error', 'error-type': 'invalid-key' },
    { ok: false, status: 403 },
  );
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  await assert.rejects(sc.getRates('USD'), {
    name: 'SoftCurrencyError',
    code: 'invalid-key',
  });
});

test('network failures throw network-error', async () => {
  global.fetch = async () => {
    throw new Error('connection refused');
  };
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  await assert.rejects(sc.getRates('USD'), { code: 'network-error' });
});

test('supportedCurrencies lists currency codes', async () => {
  mockFetch(successBody({ EUR: 0.9, GBP: 0.8 }));
  const sc = new SoftCurrency('7810ba4e8b711443a9b1ca68');
  assert.deepEqual(await sc.supportedCurrencies(), ['EUR', 'GBP']);
});
