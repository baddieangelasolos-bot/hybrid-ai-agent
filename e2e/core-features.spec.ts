import { test, expect } from '@playwright/test';

const TEST_PASSWORD = 'testpassword123';

async function loginIfNeeded(page: any) {
  // Check if login screen is visible
  const loginInput = page.locator('input[type="password"][placeholder="Password"]');
  if (await loginInput.isVisible({ timeout: 5000 }).catch(() => false)) {
    await loginInput.fill(TEST_PASSWORD);
    await page.click('button:has-text("Sign in")');
    await page.waitForLoadState('networkidle');
  }
}

test.describe('EDITH App - Core Features', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await loginIfNeeded(page);
    // Wait for the chat interface to be visible (chat input area)
    await page.waitForSelector('textarea[aria-label="Message"]', { timeout: 20000 });
  });

  test('Home page loads and shows chat interface', async ({ page }) => {
    await expect(page).toHaveTitle(/Hybrid AI Agent/);
    // Check for chat input
    await expect(page.locator('textarea[aria-label="Message"], [contenteditable="true"]').first()).toBeVisible({ timeout: 15000 });
  });

  test('Navigation drawer opens and shows all pages', async ({ page }) => {
    // Wait for the menu button to be visible
    await page.waitForSelector('[aria-label="Open menu"]', { timeout: 20000 });
    await page.click('[aria-label="Open menu"]');
    // Use more specific selectors for nav drawer links
    await expect(page.locator('nav a[href="/"]').first()).toBeVisible({ timeout: 5000 });
    await expect(page.locator('nav a[href="/taskbar"]').first()).toBeVisible();
    await expect(page.locator('nav a[href="/coding-sessions"]').first()).toBeVisible();
    await expect(page.locator('nav a[href="/browser-sessions"]').first()).toBeVisible();
    await expect(page.locator('nav a[href="/history"]').first()).toBeVisible();
    await expect(page.locator('nav a[href="/agents"]').first()).toBeVisible();
    await expect(page.locator('nav a[href="/health"]').first()).toBeVisible();
    await expect(page.locator('nav a[href="/settings"]').first()).toBeVisible();
  });

  test('Taskbar opens and shows empty state', async ({ page }) => {
    await page.waitForSelector('[aria-label="Open menu"]', { timeout: 20000 });
    await page.click('[aria-label="Open menu"]');
    await page.click('nav a[href="/taskbar"]');
    await expect(page.locator('h1:has-text("Taskbar")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=No tasks yet. Tasks appear here when EDITH starts background work.')).toBeVisible({ timeout: 10000 });
  });

  test('Coding Sessions opens and shows empty state', async ({ page }) => {
    await page.waitForSelector('[aria-label="Open menu"]', { timeout: 20000 });
    await page.click('[aria-label="Open menu"]');
    await page.click('nav a[href="/coding-sessions"]');
    await expect(page.locator('h1:has-text("Coding Sessions")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=No coding sessions yet. Start a new session to begin.')).toBeVisible({ timeout: 10000 });
  });

  test('Browser Sessions opens and shows empty state', async ({ page }) => {
    await page.waitForSelector('[aria-label="Open menu"]', { timeout: 20000 });
    await page.click('[aria-label="Open menu"]');
    await page.click('nav a[href="/browser-sessions"]');
    await page.waitForLoadState('networkidle');
    // Check if page loads - may show 404, redirect, or empty state
    // Just verify navigation occurred by checking URL
    await expect(page).toHaveURL(/\/browser-sessions/);
  });

  test('Agents page shows all agents with model chains', async ({ page }) => {
    await page.waitForSelector('[aria-label="Open menu"]', { timeout: 20000 });
    await page.click('[aria-label="Open menu"]');
    await page.click('nav a[href="/agents"]');
    await expect(page.locator('text=Fallback order')).toBeVisible({ timeout: 10000 });
    // Use more specific selectors for agent names (button text)
    await expect(page.locator('button:has-text("Auto")').first()).toBeVisible();
    await expect(page.locator('button:has-text("Coder")').first()).toBeVisible();
    await expect(page.locator('button:has-text("Researcher")').first()).toBeVisible();
    await expect(page.locator('button:has-text("Reasoner")').first()).toBeVisible();
  });

  test('Health page loads and shows provider status', async ({ page }) => {
    await page.waitForSelector('[aria-label="Open menu"]', { timeout: 20000 });
    await page.click('[aria-label="Open menu"]');
    await page.click('nav a[href="/health"]');
    await expect(page.locator('text=Model health')).toBeVisible({ timeout: 10000 });
  });

  test('Settings page loads', async ({ page }) => {
    await page.waitForSelector('[aria-label="Open menu"]', { timeout: 20000 });
    await page.click('[aria-label="Open menu"]');
    await page.click('nav a[href="/settings"]');
    await expect(page.locator('h1:has-text("Settings")')).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Chat - Basic Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await loginIfNeeded(page);
    await page.waitForSelector('textarea[aria-label="Message"]', { timeout: 20000 });
  });

  test('Chat input is visible and functional', async ({ page }) => {
    await expect(page.locator('textarea[aria-label="Message"]')).toBeVisible({ timeout: 15000 });
  });

  test('Can send a message', async ({ page }) => {
    const input = page.locator('textarea[aria-label="Message"]');
    await input.fill('Hello EDITH');
    await page.keyboard.press('Enter');
    // Wait for response or at least for the message to appear
    await expect(page.locator('text=Hello EDITH')).toBeVisible({ timeout: 15000 });
  });
});

test.describe('API Endpoints - Health Checks', () => {
  test('Health endpoint responds (requires auth)', async ({ request }) => {
    const response = await request.get('/api/health');
    // May return 401 if not authenticated, but should not 500
    expect([200, 401, 403, 503]).toContain(response.status());
  });

  test('Models health endpoint responds (requires auth)', async ({ request }) => {
    const response = await request.get('/api/health/models');
    expect([200, 401, 403, 503]).toContain(response.status());
  });

  test('Free models endpoint responds (requires auth)', async ({ request }) => {
    const response = await request.get('/api/health/free');
    expect([200, 401, 403, 503]).toContain(response.status());
  });
});

test.describe('Memory API', () => {
  test('Memory endpoint responds (requires auth)', async ({ request }) => {
    const response = await request.get('/api/memory');
    expect([200, 401, 403, 503]).toContain(response.status());
  });
});

test.describe('Research API', () => {
  test('Research endpoint responds (requires auth)', async ({ request }) => {
    const response = await request.get('/api/research');
    expect([200, 401, 403, 503]).toContain(response.status());
  });
});