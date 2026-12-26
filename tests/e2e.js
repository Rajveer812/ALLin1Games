const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

async function runE2E() {
  const testDbPath = path.join(__dirname, 'e2e-squadplay.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const port = 3205;
  const serverProc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
    env: { ...process.env, PORT: String(port), SQUADPLAY_DB_PATH: testDbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 8000);
    serverProc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });

  const base = `http://localhost:${port}`;
  let browser;

  try {
    browser = await chromium.launch({ headless: true });

    // Desktop context (1366x768) for Player 1 (Alice)
    const ctx1 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const p1 = await ctx1.newPage();

    // Mobile context (390x844) for Player 2 (Bob)
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p2 = await ctx2.newPage();

    const pageErrors = [];
    p1.on('pageerror', (e) => pageErrors.push(`p1: ${e.message}`));
    p2.on('pageerror', (e) => pageErrors.push(`p2: ${e.message}`));

    // 1. Sign up Alice on desktop
    await p1.goto(base);
    await p1.fill('input[placeholder="e.g. alex_99"]', 'e2e_alice');
    await p1.fill('input[placeholder="Min 4 characters"]', 'secret123');
    await p1.click('button:has-text("Enter SquadPlay")');
    await p1.waitForSelector('text=Ready to play, e2e_alice');

    // 2. Clear localStorage and reload to verify 30-day HttpOnly cookie auto-login!
    await p1.evaluate(() => localStorage.clear());
    await p1.reload();
    await p1.waitForSelector('text=Ready to play, e2e_alice');

    // 3. Sign up Bob on mobile
    await p2.goto(base);
    await p2.fill('input[placeholder="e.g. alex_99"]', 'e2e_bob');
    await p2.fill('input[placeholder="Min 4 characters"]', 'secret123');
    await p2.click('button:has-text("Enter SquadPlay")');
    await p2.waitForSelector('text=Ready to play, e2e_bob');

    // 4. Alice creates a Ludo room & reads Team Code
    await p1.click('button:has-text("Host Ludo")');
    await p1.waitForSelector('text=Waiting in Squad Lobby');
    const codeText = await p1.locator('.font-mono.font-extrabold.tracking-widest').first().innerText();
    const roomCode = codeText.trim();
    assert.equal(roomCode.length, 6);

    // 5. Bob joins via Team Code on mobile & verifies mobile Game/Chat tabs
    await p2.fill('input[placeholder*="ENTER TEAM CODE"]', roomCode);
    await p2.click('button:has-text("Join Team")');
    await p2.waitForSelector('button:has-text("Squad Chat")');
    await p2.click('button:has-text("Squad Chat")');
    await p2.fill('input[placeholder*="Chat with squad"]', 'Hello from mobile!');
    await p2.press('input[placeholder*="Chat with squad"]', 'Enter');
    await p1.waitForSelector('text=Hello from mobile!');
    await p2.click('button:has-text("Game Stage")');

    // 6. Start Ludo & Alice rolls dice (verify both see roll event)
    await p1.click('button:has-text("Start Ludo")');
    await p1.waitForSelector('text=Roll Dice');
    await p1.click('button:has-text("Roll Dice")');
    await p2.waitForSelector('text=e2e_alice rolled');

    // 7. Switch to Desk Slide, start & place piece
    await p1.click('button:has-text("Lobby")');
    await p1.click('button:has-text("Desk Slide")');
    await p1.click('button:has-text("Start Desk Slide")');
    await p1.waitForSelector('text=Phase 1');
    // Click center node (4) on Desk Slide SVG
    const svgBox = await p1.locator('svg[viewBox="0 0 400 400"]').boundingBox();
    assert.ok(svgBox);
    await p1.mouse.click(svgBox.x + svgBox.width / 2, svgBox.y + svgBox.height / 2);
    await p2.waitForSelector('text=e2e_bob\'s turn to place a piece');

    // 8. Switch to Pen Fight, start & drag slingshot behind pen
    await p1.click('button:has-text("Lobby")');
    await p1.click('button:has-text("Pen Fight")');
    await p1.click('button:has-text("Start Pen Fight")');
    await p1.waitForSelector('text=Drag back anywhere on the desk');
    const deskSvg = p1.locator('svg[viewBox="0 0 800 500"]');
    const deskBox = await deskSvg.boundingBox();
    assert.ok(deskBox);
    const startX = deskBox.x + deskBox.width * 0.35;
    const startY = deskBox.y + deskBox.height * 0.5;
    await p1.mouse.move(startX, startY);
    await p1.mouse.down();
    await p1.mouse.move(startX - 80, startY, { steps: 5 });
    await p1.mouse.up();
    await p2.waitForSelector('text=e2e_bob\'s turn!');

    // 9. Friend Request + DM Live Typing Indicator
    await p1.click('button:has-text("Friends")');
    await p1.fill('input[placeholder="Search username..."]', 'e2e_bob');
    await p1.click('button:has-text("Add")');
    await p2.click('button[title="Friends"], button:has(svg.lucide-users)');
    await p2.waitForSelector('button[title="Accept"]');
    await p2.click('button[title="Accept"]');
    await p2.waitForSelector('button[title="Personal Message"]');
    await p2.click('button[title="Personal Message"]');

    await p1.waitForSelector('button[title="Personal Message"]');
    await p1.click('button[title="Personal Message"]');
    await p1.fill('input[placeholder*="Message e2e_bob"]', 'Are you ready');
    await p2.waitForSelector('text=typing...');

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    console.log('✓ Playwright E2E browser tests passed: Cookie Auto-Login, Mobile Tabs, Chat, Ludo, Desk Slide, Pen Fight & DM Typing!');
  } finally {
    await browser?.close();
    serverProc.kill();
    setTimeout(() => {
      for (const suffix of ['', '-wal', '-shm']) {
        const f = testDbPath + suffix;
        if (fs.existsSync(f)) {
          try { fs.unlinkSync(f); } catch {}
        }
      }
    }, 250);
  }
}

runE2E().catch((err) => {
  console.error(err);
  process.exit(1);
});
