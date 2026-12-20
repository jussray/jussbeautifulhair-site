import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchCommerceCatalog } from '../client/src/lib/shopifyCatalog.ts';

test('customer catalog never falls back to Shopify, including a legacy provider response', async (t) => {
  for (const [body, status] of [
    [{ mode: 'shopify', products: [] }, 200],
    [{ mode: 'jusspay_unavailable', products: [] }, 200],
    [{ mode: 'live', products: [] }, 200],
    [{ mode: 'live', products: [{ id: 'unverified' }] }, 200],
    [{}, 503],
  ]) {
    const calls = [];
    const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push([url, options.method, options.cache]);
      return Response.json(body, { status });
    });
    await assert.rejects(fetchCommerceCatalog());
    assert.deepEqual(calls, [['/api/commerce/catalog', 'GET', 'no-store']]);
    mock.mock.restore();
  }
});
