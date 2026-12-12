// AI Platform Integration Test Script
// Usage: node scripts/test-ai-integration.js

'use strict';

require('../src/config').ensureDirs();
const { initDb, getDb } = require('../src/db');
const principalService = require('../src/auth/principal-service');
const sessionService = require('../src/auth/session-service');
const projectService = require('../src/project/project-service');
const { createAdapter, AlexandriaClient } = require('../src/integrations/ai-platform');

async function runTests() {
  console.log('=== AI Platform Integration Tests ===\n');
  
  initDb();
  
  // Debug: check database schema
  const db = getDb();
  const schema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='record_versions'").get();
  console.log('record_versions schema:', schema ? schema.sql : 'NOT FOUND');
  
  // Create test principal
  let principal;
  try {
    principal = principalService.registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'test-ai@alexandria.local',
      password: 'TestPass1234!',
    });
    console.log('✓ Created test principal:', principal.principalId);
  } catch (err) {
    if (err.message.includes('already exists')) {
      const auth = principalService.authenticatePrincipal('test-ai@alexandria.local', 'TestPass1234!');
      principal = auth.principal;
      console.log('✓ Using existing test principal:', principal.principalId);
    } else {
      throw err;
    }
  }
  
  // Create test project
  let project;
  try {
    project = projectService.createProject({
      name: 'AI Integration Test Project',
      description: 'Test project for AI platform integration',
      ownerId: principal.principalId,
      classification: 'INTERNAL',
    });
    console.log('✓ Created test project:', project.project_id);
  } catch (err) {
    // Find existing
    const projects = projectService.listProjectsForPrincipal(principal.principalId);
    project = projects[0];
    console.log('✓ Using existing test project:', project.project_id);
  }
  
  // Test 1: Custom Adapter with email/password
  console.log('\n--- Test 1: Custom Adapter (email/password) ---');
  try {
    const client = await AlexandriaClient.create('custom', {
      email: 'test-ai@alexandria.local',
      password: 'TestPass1234!',
      projectId: project.project_id,
    });
    
    const ctx = client.getContext();
    console.log('✓ Authenticated:', ctx.principalId, ctx.principalType, ctx.projectId);
    console.log('  Permissions:', ctx.permissions.length);
    
    // Test file knowledge
    const receipt = await client.fileKnowledge({
      title: 'AI Integration Test Record',
      recordType: 'TEST-RECORD',
      category: 'TECHNICAL-REFERENCE',
      content: 'This is a test record created by the AI platform integration test.',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: { sourceType: 'AI-INTEGRATION-TEST', originatingAgent: 'test-script' },
      tags: ['test', 'ai-integration'],
    });
    console.log('✓ Filed knowledge:', receipt.status, receipt.recordId);
    const testRecordId = receipt.recordId;
    
    // Test search
    const searchResults = await client.searchKnowledge('AI Integration', { type: 'fulltext', limit: 5 });
    console.log('✓ Search results:', searchResults.results.length, 'records found');
    
    // Test retrieve
    const record = await client.retrieveRecord(testRecordId);
    console.log('✓ Retrieved record:', record.title, '(v' + record.version + ')');
    
    // Test project context
    const context = await client.getProjectContext();
    console.log('✓ Project context assembled:', Object.keys(context.records).join(', '));
    
    // Test handover
    const handover = await client.createHandover({
      projectId: project.project_id,
      task: 'Testing AI platform integration',
      workCompleted: 'Created test principal, project, and filed test record',
      decisionsMade: 'Used custom adapter with email/password authentication',
      outstandingWork: 'Test other platform adapters',
      nextActions: 'Run tests for Kilo, Claude, Gemini adapters',
      knowledgeReferences: [testRecordId],
    });
    console.log('✓ Created handover:', handover.recordId);
    
    // Test get handover
    const latestHandover = await client.getLatestHandover();
    console.log('✓ Retrieved latest handover:', latestHandover.handover?.title);
    
    // Test record history
    const history = await client.getRecordHistory(testRecordId);
    console.log('✓ Record history:', history.length, 'versions');
    
    // Test project listing
    const projects = await client.listProjects();
    console.log('✓ Listed projects:', projects.length);
    
    console.log('\n✓ All Custom Adapter tests passed!');
  } catch (err) {
    console.error('✗ Custom Adapter test failed:', err.message);
    console.error(err.stack);
  }
  
  // Test 2: Custom Adapter with session token
  console.log('\n--- Test 2: Custom Adapter (session token) ---');
  try {
    const session = sessionService.createSession({
      principalId: principal.principalId,
      projectId: project.project_id,
      permissions: require('../src/auth/authorization').OWNER_PERMISSIONS.slice(),
    });
    console.log('Created session:', session.sessionId, 'token length:', session.sessionToken.length);
    
    // Debug: check if session can be resolved immediately
    const validation = sessionService.resolveSessionFromToken(session.sessionToken);
    console.log('Direct validation:', validation.ok ? 'OK' : 'FAILED - ' + validation.reason);
    if (!validation.ok) {
      // Debug: check database
      const db = require('../src/db').getDb();
      const sessions = db.prepare('SELECT * FROM sessions WHERE is_active = 1 AND revoked_at IS NULL').all();
      console.log('Active sessions in DB:', sessions.length);
      const dbSession = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(session.sessionId);
      console.log('Our session in DB:', dbSession ? 'FOUND' : 'NOT FOUND');
      if (dbSession) {
        console.log('  is_active:', dbSession.is_active, 'revoked_at:', dbSession.revoked_at, 'expires_at:', dbSession.expires_at);
        const crypto = require('node:crypto');
        const hash = crypto.createHash('sha256').update(session.sessionToken).update(dbSession.session_token_salt).digest('hex');
        console.log('  Hash match:', hash === dbSession.session_token_hash);
      }
    }
    
    const client = await AlexandriaClient.create('custom', {
      sessionToken: session.sessionToken,
    });
    
    const ctx = client.getContext();
    console.log('✓ Authenticated with session token:', ctx.principalId, ctx.projectId);
    
    // Test switching project (should work since we're owner)
    const switched = await client.switchProject(project.project_id);
    console.log('✓ Switched project context:', switched.projectId);
    
    console.log('\n✓ Session token authentication test passed!');
  } catch (err) {
    console.error('✗ Session token test failed:', err.message);
    console.error(err.stack);
  }
  
  // Test 3: Kilo Adapter
  console.log('\n--- Test 3: Kilo Adapter ---');
  try {
    const session = await sessionService.createSession({
      principalId: principal.principalId,
      projectId: project.project_id,
      permissions: require('../src/auth/authorization').OWNER_PERMISSIONS.slice(),
    });
    console.log('Created session for Kilo:', session.sessionId, 'token length:', session.sessionToken.length);
    
    const validation = sessionService.resolveSessionFromToken(session.sessionToken);
    console.log('Direct validation:', validation.ok ? 'OK' : 'FAILED - ' + validation.reason);
    
    const kiloAdapter = createAdapter('kilo', {
      sessionToken: session.sessionToken,
    });
    
    await kiloAdapter.authenticate();
    const ctx = kiloAdapter.getContext();
    console.log('✓ Kilo adapter authenticated:', ctx.principalId, ctx.platform);
    
    console.log('\n✓ Kilo Adapter test passed!');
  } catch (err) {
    console.error('✗ Kilo Adapter test failed:', err.message);
    console.error(err.stack);
  }
  
  // Test 4: Error handling
  console.log('\n--- Test 4: Error Handling ---');
  try {
    const client = await AlexandriaClient.create('custom', {
      email: 'nonexistent@alexandria.local',
      password: 'WrongPass1234!',
    });
    console.error('✗ Should have failed');
  } catch (err) {
    console.log('✓ Correctly rejected invalid credentials:', err.message);
  }
  
  try {
    const client = await AlexandriaClient.create('custom', {
      email: 'test-ai@alexandria.local',
      password: 'TestPass1234!',
      // No projectId - should fail for data operations
    });
    await client.fileKnowledge({
      title: 'Test',
      recordType: 'TEST',
      category: 'TEST',
      content: 'Test',
    });
    console.error('✗ Should have failed without project context');
  } catch (err) {
    console.log('✓ Correctly requires project context:', err.message);
  }
  
  try {
    await AlexandriaClient.create('unsupported-platform', {});
    console.error('✗ Should have failed');
  } catch (err) {
    console.log('✓ Correctly rejects unsupported platform:', err.message);
  }
  
  console.log('\n✓ All error handling tests passed!');
  
  console.log('\n=== All AI Platform Integration Tests Completed ===');
}

// Run tests
runTests().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
}).finally(() => {
  require('../src/db').closeDb();
});