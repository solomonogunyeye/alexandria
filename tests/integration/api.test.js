import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { resetDatabase, closeDb } from '../setup.js';
import { createApp } from '../../src/api/app.js';

describe('REST API integration', () => {
  let app;
  let server;

  beforeEach(async () => {
    resetDatabase();
    app = await createApp();
    server = app.listen(0);
    // Bootstrap: register the owner principal (first registration requires no session)
    await req('/api/v1/principals', 'POST', {
      principalType: 'owner',
      authIdentifier: 'owner@alexandria.local',
      password: 'OwnerPass1234!',
    }, null);
  });

  afterAll(() => {
    if (server) server.close();
    closeDb();
  });

  const req = (path, method, body, cookie) => new Promise((resolve, reject) => {
    const http = require('node:http');
    const address = server.address();
    const req_ = http.request({
      host: '127.0.0.1',
      port: address.port,
      path,
      method,
      headers: Object.assign({},
        body ? { 'Content-Type': 'application/json' } : {},
        cookie ? { Cookie: cookie } : {},
      ),
    }, (response) => {
      let data = '';
      response.on('data', (d) => { data += d; });
      response.on('end', () => {
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body: data ? JSON.parse(data) : {},
        });
      });
    });
    req_.on('error', reject);
    if (body) req_.write(JSON.stringify(body));
    req_.end();
  });

  const loginAsOwner = async (projectId = null) => {
    const res = await req('/api/v1/auth/login', 'POST', {
      authIdentifier: 'owner@alexandria.local',
      password: 'OwnerPass1234!',
      ...(projectId ? { projectId } : {}),
    }, null);
    expect(res.status).toBe(200);
    return res.headers['set-cookie'][0].split(';')[0];
  };

  it('health endpoint returns healthy', async () => {
    const res = await req('/api/v1/health', 'GET', null, null);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.database.ok).toBe(true);
  });

  it('login without project returns session with no project context', async () => {
    const res = await req('/api/v1/auth/login', 'POST', {
      authIdentifier: 'owner@alexandria.local',
      password: 'OwnerPass1234!',
    }, null);
    expect(res.status).toBe(200);
    expect(res.body.sessionId).toBeDefined();
    expect(res.body.project).toBeNull();
    expect(res.body.permissions.length).toBeGreaterThan(0);
    const setCookie = res.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    expect(setCookie[0]).toContain('alexandria_session=');
    expect(setCookie[0]).toContain('HttpOnly');
  });

  it('login returns Set-Cookie with secure attributes', async () => {
    const res = await req('/api/v1/auth/login', 'POST', {
      authIdentifier: 'owner@alexandria.local',
      password: 'OwnerPass1234!',
    }, null);
    expect(res.status).toBe(200);
    const setCookie = res.headers['set-cookie'][0];
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
  });

  it('session endpoint returns current session', async () => {
    const cookie = await loginAsOwner();
    const res = await req('/api/v1/auth/session', 'GET', null, cookie);
    expect(res.status).toBe(200);
    expect(res.body.sessionId).toBeDefined();
    expect(res.body.principal.principalId).toBeDefined();
  });

  it('create project requires authentication', async () => {
    const res = await req('/api/v1/projects', 'POST', {
      name: 'No Auth Project',
      description: 'desc',
      classification: 'INTERNAL',
    }, null);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('authentication_required');
  });

  it('create project then login into project', async () => {
    const cookie = await loginAsOwner();
    const createRes = await req('/api/v1/projects', 'POST', {
      name: 'Integration Project',
      description: 'desc',
      classification: 'INTERNAL',
    }, cookie);
    expect(createRes.status).toBe(201);
    const projectId = createRes.body.project.project_id;

    const cookie2 = await loginAsOwner(projectId);
    expect(createRes.body.project.project_id).toBe(projectId);
    // The login into project should return the project context
    const loginRes = await req('/api/v1/auth/session', 'GET', null, cookie2);
    expect(loginRes.body.project.project_id).toBe(projectId);
    expect(loginRes.body.permissions).toContain('record:create');

    const fileRes = await req('/api/v1/knowledge', 'POST', {
      title: 'Integration Test Record',
      recordType: 'PROJECT-DECISION',
      category: 'PROJECT-DECISION',
      content: 'Integration test content.',
      classification: 'INTERNAL',
      importance: 'HIGH',
      scope: 'PROJECT',
      source: { sourceType: 'SESSION-SUMMARY', sourceReference: 'integration-test', originatingModel: 'codex' },
    }, cookie2);
    expect(fileRes.status).toBe(201);
    expect(fileRes.body.receipt.status).toBe('SAVED');

    const searchRes = await req(
      `/api/v1/search?query=integration&type=fulltext&projectId=${projectId}`,
      'GET', null, cookie2
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.total).toBeGreaterThanOrEqual(1);

    const recordId = fileRes.body.receipt.recordId;
    const getRes = await req(`/api/v1/knowledge/${recordId}?projectId=${projectId}`, 'GET', null, cookie2);
    expect(getRes.status).toBe(200);
    expect(getRes.body.record.title).toBe('Integration Test Record');
    expect(getRes.body.record.content_hash).toBeDefined();
  });

  it('unauthenticated access to knowledge is denied', async () => {
    const res = await req('/api/v1/knowledge', 'POST', {
      title: 'Test',
      recordType: 'USER-REFERENCE',
      category: 'TEST',
      content: 'content',
    }, null);
    expect(res.status).toBe(401);
  });

  it('404 for unknown route', async () => {
    const res = await req('/api/v1/nonexistent', 'GET', null, null);
    expect(res.status).toBe(404);
  });
});
