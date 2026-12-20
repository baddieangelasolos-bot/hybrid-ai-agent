"""E2E: Appearance switches: Glass look and High contrast set the page flags, survive reload. Run: APP_PASSWORD=<pw> python3 e2e/appearance.py"""
import os
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']
ok=True
def rec(n,c,note=''):
    global ok; ok=ok and c; print('PASS' if c else 'FAIL', n, note, flush=True)
flag=lambda pg: pg.evaluate("[document.documentElement.dataset.glass||'', document.documentElement.dataset.contrast||''].join('/')")
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':800}); pg=c.new_page()
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    pg.goto(BASE+'/settings/appearance'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
    g=pg.get_by_role('switch', name='Glass look'); h=pg.get_by_role('switch', name='High contrast')
    rec('both switches exist; glass starts ON, contrast OFF', g.count()==1 and h.count()==1 and g.get_attribute('aria-checked')=='true' and h.get_attribute('aria-checked')=='false' and flag(pg)=='/')
    g.click(); pg.wait_for_timeout(300); rec('Glass OFF sets data-glass=off', flag(pg)=='off/')
    h.click(); pg.wait_for_timeout(300); rec('High contrast sets data-contrast=high', flag(pg)=='off/high')
    pg.reload(); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1200)
    rec('both survive a reload (also before the page paints)', flag(pg)=='off/high')
    pg.get_by_role('switch', name='Glass look').click(); pg.get_by_role('switch', name='High contrast').click(); pg.wait_for_timeout(300)
    rec('turning both back restores the default look', flag(pg)=='/')
    b.close()
print('SUMMARY', 'OK' if ok else 'FAILED')
