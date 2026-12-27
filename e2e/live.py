"""Checks the real app as the owner would. Password comes from the environment and is never written to a file.
Run: EDITH_PASSWORD=... python3 e2e/live.py "As a team, plan, build and review a spiderman game"
"""
import os, sys, time
from playwright.sync_api import sync_playwright

URL = os.environ.get('EDITH_URL', 'https://hybrid-ai-agent.vercel.app')
ask = sys.argv[1] if len(sys.argv) > 1 else 'Say hello in one line'

with sync_playwright() as p:
    page = p.chromium.launch().new_page(viewport={'width': 390, 'height': 844})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    page.fill('input[type=password]', os.environ['EDITH_PASSWORD'])
    page.keyboard.press('Enter')
    box = page.get_by_placeholder('Ask anything')
    box.wait_for(timeout=30000)
    box.fill(ask)
    start = time.time()
    page.keyboard.press('Enter')
    page.wait_for_timeout(3000)
    stop = page.get_by_role('button', name='Stop')
    while stop.count() and time.time() - start < 330:
        page.wait_for_timeout(2000)
    print('seconds', round(time.time() - start), 'finished', stop.count() == 0, 'errors', errors)
    print(page.locator('body').inner_text()[-1500:])
    page.screenshot(path='live.png', full_page=True)
