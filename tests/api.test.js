const request = require('supertest');

const app = require('../src/app');
const { resetStore } = require('../src/routes/items');

beforeEach(() => {
  resetStore();
});

describe('GET /health', () => {
  it('reports ok with an uptime value', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptime).toBe('number');
  });
});

describe('GET /items', () => {
  it('returns an empty list initially', async () => {
    const res = await request(app).get('/items');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });

  it('returns previously created items', async () => {
    await request(app).post('/items').send({ name: 'bolt', quantity: 12 });
    await request(app).post('/items').send({ name: 'washer' });

    const res = await request(app).get('/items');

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0]).toEqual({ id: 1, name: 'bolt', quantity: 12 });
    expect(res.body.items[1]).toEqual({ id: 2, name: 'washer', quantity: 1 });
  });
});

describe('GET /items/:id', () => {
  it('returns a single item by id', async () => {
    const created = await request(app).post('/items').send({ name: 'nut' });

    const res = await request(app).get(`/items/${created.body.item.id}`);

    expect(res.status).toBe(200);
    expect(res.body.item).toEqual({ id: 1, name: 'nut', quantity: 1 });
  });

  it('returns 404 for an id that does not exist', async () => {
    const res = await request(app).get('/items/999');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/);
  });

  it('returns 400 for a non-numeric id', async () => {
    const res = await request(app).get('/items/abc');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/positive integer/);
  });

  it('returns 400 for a negative id', async () => {
    const res = await request(app).get('/items/-1');

    expect(res.status).toBe(400);
  });
});

describe('POST /items', () => {
  it('creates an item and returns 201 with the stored representation', async () => {
    const res = await request(app).post('/items').send({ name: 'gear', quantity: 3 });

    expect(res.status).toBe(201);
    expect(res.body.item).toEqual({ id: 1, name: 'gear', quantity: 3 });
  });

  it('defaults quantity to 1 when omitted', async () => {
    const res = await request(app).post('/items').send({ name: 'spring' });

    expect(res.status).toBe(201);
    expect(res.body.item.quantity).toBe(1);
  });

  it('assigns sequential ids', async () => {
    const first = await request(app).post('/items').send({ name: 'a' });
    const second = await request(app).post('/items').send({ name: 'b' });

    expect(first.body.item.id).toBe(1);
    expect(second.body.item.id).toBe(2);
  });

  it('rejects a missing name', async () => {
    const res = await request(app).post('/items').send({ quantity: 2 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid request body');
    expect(res.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'name' })]),
    );
  });

  it('rejects an empty name', async () => {
    const res = await request(app).post('/items').send({ name: '   ' });

    expect(res.status).toBe(400);
  });

  it('rejects a name longer than 100 characters', async () => {
    const res = await request(app).post('/items').send({ name: 'x'.repeat(101) });

    expect(res.status).toBe(400);
  });

  it('rejects a non-string name', async () => {
    const res = await request(app).post('/items').send({ name: 42 });

    expect(res.status).toBe(400);
  });

  it('rejects a negative quantity', async () => {
    const res = await request(app).post('/items').send({ name: 'cog', quantity: -1 });

    expect(res.status).toBe(400);
  });

  it('rejects a fractional quantity', async () => {
    const res = await request(app).post('/items').send({ name: 'cog', quantity: 1.5 });

    expect(res.status).toBe(400);
  });

  it('rejects unknown fields', async () => {
    const res = await request(app).post('/items').send({ name: 'cog', color: 'red' });

    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: expect.stringMatching(/unrecognized/i) })]),
    );
  });

  it('rejects malformed JSON with 400, not 500', async () => {
    const res = await request(app)
      .post('/items')
      .set('Content-Type', 'application/json')
      .send('{"name": "broken"');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/valid JSON/);
  });

  it('does not store anything when validation fails', async () => {
    await request(app).post('/items').send({ name: '' });

    const res = await request(app).get('/items');
    expect(res.body.items).toHaveLength(0);
  });
});

describe('DELETE /items/:id', () => {
  it('deletes an existing item and returns 204', async () => {
    await request(app).post('/items').send({ name: 'rivet' });

    const del = await request(app).delete('/items/1');
    expect(del.status).toBe(204);

    const res = await request(app).get('/items');
    expect(res.body.items).toHaveLength(0);
  });

  it('returns 404 when deleting an item that does not exist', async () => {
    const res = await request(app).delete('/items/42');

    expect(res.status).toBe(404);
  });

  it('returns 400 for a non-numeric id', async () => {
    const res = await request(app).delete('/items/abc');

    expect(res.status).toBe(400);
  });
});

describe('unknown routes', () => {
  it('returns a JSON 404 body', async () => {
    const res = await request(app).get('/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not found' });
  });
});

describe('GET /metrics', () => {
  it('exposes Prometheus metrics in text format', async () => {
    const res = await request(app).get('/metrics');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('process_cpu_user_seconds_total');
  });

  it('counts requests with method, route and status labels', async () => {
    await request(app).get('/items');
    await request(app).post('/items').send({ name: 'tracked' });

    const res = await request(app).get('/metrics');

    expect(res.text).toMatch(/http_requests_total\{[^}]*method="GET"[^}]*route="\/items\/?"[^}]*status_code="200"[^}]*\}/);
    expect(res.text).toMatch(/http_requests_total\{[^}]*method="POST"[^}]*status_code="201"[^}]*\}/);
  });

  it('records client errors in the error counter', async () => {
    await request(app).post('/items').send({});

    const res = await request(app).get('/metrics');

    expect(res.text).toMatch(/http_request_errors_total\{[^}]*status_code="400"[^}]*\}/);
  });

  it('observes request latency in the histogram', async () => {
    await request(app).get('/health');

    const res = await request(app).get('/metrics');

    expect(res.text).toContain('http_request_duration_seconds_bucket');
    expect(res.text).toMatch(/http_request_duration_seconds_count\{[^}]*route="\/health"[^}]*\}/);
  });

  it('groups 404s under a single route label to bound cardinality', async () => {
    await request(app).get('/random-path-1');
    await request(app).get('/random-path-2');

    const res = await request(app).get('/metrics');

    // The registry is shared across tests, so assert the label exists rather
    // than pinning an exact count that depends on test ordering.
    expect(res.text).toMatch(/http_requests_total\{[^}]*route="unmatched"[^}]*\} \d+/);
    expect(res.text).not.toContain('random-path');
  });

  it('does not count scrapes of /metrics itself', async () => {
    await request(app).get('/metrics');
    const res = await request(app).get('/metrics');

    expect(res.text).not.toMatch(/http_requests_total\{[^}]*route="\/metrics"/);
  });

  describe('security headers', () => {
    it('sets helmet defaults on responses', async () => {
      const res = await request(app).get('/health');

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });
  });
});
