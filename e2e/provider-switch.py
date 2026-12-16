"""E2E: every provider row on /health has an on/off switch; switching one off shows 'Switched off', survives reload, and the chat request carries it.
Run: APP_PASSWORD=<pw> npx next start -p 3100 &  then  APP_PASSWORD=<pw> python3 e2e/provider-switch.py"""
import os, json
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']
ok=True
def rec(n,c,note=''):
    global ok; ok=ok and c; print('PASS' if c else 'FAIL', n, note, flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':800}); pg=c.new_page()
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    pg.goto(BASE+'/health'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1500)
    rows=pg.locator('.prov-row'); sw=pg.locator('.prov-row').locator('xpath=..').locator('button[role=switch]')
    rec('each provider row has a switch', rows.count()>=6 and sw.count()==rows.count(), f'rows={rows.count()} switches={sw.count()}')
    first=sw.first
    rec('switch starts ON', first.get_attribute('aria-checked')=='true')
    first.click(); pg.wait_for_timeout(400)
    rec('switch turns OFF', first.get_attribute('aria-checked')=='false')
    rec('row says Switched off', 'Switched off' in pg.inner_text('body'))
    pg.reload(); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1500)
    rec('OFF survives reload', pg.locator('.prov-row').locator('xpath=..').locator('button[role=switch]').first.get_attribute('aria-checked')=='false')
    # chat request carries the disabled list
    bodies=[]
    pg.on('request', lambda r: bodies.append(r.post_data) if r.url.endswith('/api/chat') and r.method=='POST' else None)
    pg.goto(BASE+'/'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
    box=pg.locator('textarea').first; box.fill('hello'); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(4000)
    pd=bodies[0] if bodies else ''
    rec('chat request lists the switched-off provider', '"disabledProviders":["' in (pd or ''), (pd or '')[pd.find('disabledProviders'):][:60] if pd else 'no request seen')
    b.close()
print('SUMMARY', 'OK' if ok else 'FAILED')
