import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { connectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { sanitizeRichText } from '../src/services/security/sanitizeHtml.js';
import { applyDomAction } from '../src/services/editor/domOperations.js';
import { templatizeBlock } from '../src/services/clone/06-templatizer.js';
import { PERMISSIONS, hasPermission } from '../src/config/permissions.js';

describe('Editor Role & Permission Boundaries (E-63..E-67 + Capabilities)', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDB();
  }, 20000);

  it('E-63/E-64: Editor role does NOT have user-management, clone, site-delete, or theme-code permissions', () => {
    const editorUser = { role: 'editor', permissions: [] };

    expect(hasPermission(editorUser, PERMISSIONS.USERS_CREATE)).toBe(false);
    expect(hasPermission(editorUser, PERMISSIONS.USERS_UPDATE)).toBe(false);
    expect(hasPermission(editorUser, PERMISSIONS.CLONE_START)).toBe(false);
    expect(hasPermission(editorUser, PERMISSIONS.SITES_DELETE)).toBe(false);
    expect(hasPermission(editorUser, PERMISSIONS.THEME_EDIT_GLOBAL_CSS)).toBe(false);
    expect(hasPermission(editorUser, PERMISSIONS.BLOCKS_EDIT_CODE)).toBe(false);
    expect(hasPermission(editorUser, PERMISSIONS.PAGES_UPDATE)).toBe(true);
  });

  it('E-67: Scoped faculty/volunteer (E4) cannot publish directly and must submit for review', () => {
    const volunteer = { role: 'faculty', permissions: [] };
    expect(hasPermission(volunteer, PERMISSIONS.PAGES_SUBMIT_REVIEW)).toBe(true);
    expect(hasPermission(volunteer, PERMISSIONS.PAGES_PUBLISH)).toBe(false);
  });

  it('E-64 (API level): Unauthenticated and invalid-token requests to user/clone/settings APIs are rejected', async () => {
    const fakeToken = jwt.sign({ sub: '000000000000000000000001', role: 'editor' }, env.JWT_SECRET);

    const unauthRes = await request(app).get('/api/users');
    expect(unauthRes.status).toBe(401);

    const badRes = await request(app)
      .post('/api/clone')
      .set('Authorization', `Bearer ${fakeToken}`)
      .send({ url: 'https://example.com', consent: true });
    expect([401, 403]).toContain(badRes.status);
  }, 15000);

  it('E-66: sanitizeRichText strips <script>, event handlers, and Word/WhatsApp junk while keeping safe markup', () => {
    const dirty =
      '<p class="MsoNormal" style="font-family:Calibri">Notice 📅 <script>alert(1)</script><a href="https://example.com" onclick="steal()">Read</a></p>';
    const clean = sanitizeRichText(dirty);
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('font-family');
    expect(clean).toContain('Notice 📅');
    expect(clean).toContain('href="https://example.com"');
  });

  it('Visual DOM Editor: duplicate menu item, update text/style, insert element, and delete element work deterministically', () => {
    const sampleHtml =
      '<nav><ul><li><a href="/about">About</a></li><li><a href="/freeship">Freeship &amp; Scholarship</a></li></ul></nav>';
    const initial = templatizeBlock(sampleHtml, 'Navbar');
    const block = { name: 'Navbar', ...initial };

    const duped = applyDomAction(block, {
      action: 'duplicate_element',
      elementPath: [0, 0, 1, 0],
      updates: { text: 'Alumni Portal', href: '/alumni' }
    });
    expect(Object.values(duped.content).some((v) => v?.label === 'Alumni Portal' && v?.url === '/alumni')).toBe(true);

    const styled = applyDomAction(
      { name: 'Navbar', ...duped },
      { action: 'update_element', elementPath: [0, 0, 2, 0], updates: { styles: { color: '#ffffff', backgroundColor: '#991b1b' } } }
    );
    expect(styled.template).toContain('#991b1b');

    const deleted = applyDomAction(
      { name: 'Navbar', ...styled },
      { action: 'delete_element', elementPath: [0, 0, 2] }
    );
    expect(Object.values(deleted.content).some((v) => v?.label === 'Alumni Portal')).toBe(false);
  });
});
