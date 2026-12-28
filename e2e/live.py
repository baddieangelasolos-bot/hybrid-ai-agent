# Uses the LIVE app like the owner does. EDITH_PASSWORD comes from the environment and is never written down.
# Run: EDITH_PASSWORD=... python3 e2e/live.py "message" ["message" ...]
import os, sys, time
from playwright.sync_api import sync_playwright

URL = os.environ.get('EDITH_URL', 'https://hybrid-ai-agent.vercel.app')
with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={'width': 390, 'height': 700})
    errors = []
    g.on('pageerror', lambda e: errors.append(str(e)[:200]))
    g.goto(URL)
    g.fill('input[type=password]', os.environ['EDITH_PASSWORD'])
    g.keyboard.press('Enter')
    g.wait_for_selector('textarea', timeout=30000)
    for n, text in enumerate(sys.argv[1:]):
        g.goto(URL)
        g.wait_for_selector('textarea', timeout=30000)
        g.fill('textarea', text)
        g.keyboard.press('Enter')
        if g.input_value('textarea'):
            g.get_by_role('button', name='Send').click()
        start = time.time()
        time.sleep(6)
        # busy while the Stop button is there
        while g.get_by_role('button', name='Stop').count() and time.time() - start < float(os.environ.get('WAIT', '320')):
            time.sleep(3)
        busy = g.get_by_role('button', name='Stop').count()
        g.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
        print(f'--- {n}: {text}\nstill busy: {bool(busy)} after {int(time.time() - start)}s')
        print(g.inner_text('body')[-int(os.environ.get('TAIL', '2500')):])
        g.screenshot(path=f'/tmp/live{n}.png')
        preview = g.get_by_role('button', name='Preview')
        print('preview buttons:', preview.count())
        if preview.count():
            preview.last.click()
            time.sleep(4)
            g.locator('iframe').last.scroll_into_view_if_needed()
            g.screenshot(path=f'/tmp/game{n}.png')
    print('page errors:', errors[:3])
    b.close()
