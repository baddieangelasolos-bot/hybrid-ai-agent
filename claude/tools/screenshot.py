#!/usr/bin/env python3
"""Phone-size screenshots of a local build, saved to /tmp/shot-*.png. Start the app first:
APP_PASSWORD=localtest123 npx next build && APP_PASSWORD=localtest123 npx next start -p 3100
Then: APP_PASSWORD=localtest123 python3 claude/tools/screenshot.py [/path ...]"""
import os, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('EDITH_URL', 'http://localhost:3100')
pages = sys.argv[1:] or ['/', '/agents', '/tasks', '/history', '/health', '/settings']
with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={'width': 390, 'height': 844})
    g.goto(URL)
    g.fill('input[type=password]', os.environ['APP_PASSWORD'])
    g.keyboard.press('Enter')
    g.wait_for_selector('textarea')
    for path in pages:
        g.goto(URL + path)
        g.wait_for_timeout(1800)
        name = '/tmp/shot-%s.png' % (path.strip('/').replace('/', '-') or 'home')
        g.screenshot(path=name)
        print(name)
    b.close()
