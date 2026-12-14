"""E2E smoke test (Playwright, python). Run: APP_PASSWORD=<pw> npx next start -p 3100 &  then  APP_PASSWORD=<pw> python3 e2e/smoke.py
Checks login, every page, the composer send, mobile overflow. 503 on /api/storage is expected without Google Drive."""
import json, sys, time, os
os.makedirs('/tmp/e2e-shots', exist_ok=True)
from playwright.sync_api import sync_playwright
import os
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']  # never hardcode the password
routes=['/','/agents','/health','/history','/whiteboard','/settings','/settings/appearance','/settings/chat','/settings/voice','/settings/profile','/settings/memory','/settings/app','/settings/env','/settings/custom-agents','/settings/commands','/settings/self-modifier']
res=[]; errs=[]
def rec(name, ok, note=''):
    res.append((name, ok, note)); print(('PASS' if ok else 'FAIL'), name, note, flush=True)
with sync_playwright() as p:
    b=p.chromium.launch()
    def ctx(w,h,scheme='dark'):
        c=b.new_context(viewport={'width':w,'height':h}, color_scheme=scheme); pg=c.new_page()
        pg.on('pageerror', lambda e: errs.append(('pageerror',pg.url,str(e)[:200])))
        pg.on('console', lambda m: errs.append(('console',pg.url,m.text[:200])) if m.type=='error' else None)
        return c,pg
    c,pg=ctx(1280,800)
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pwi=pg.locator('input[type=password]').first
    rec('login screen shown', pwi.count()>0)
    pwi.fill('wrongpass'); pwi.press('Enter'); pg.wait_for_timeout(800)
    rec('wrong password rejected', pg.locator('input[type=password]').count()>0)
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    rec('right password enters app', pg.locator('input[type=password]').count()==0, pg.url)
    r=pg.request.get(BASE+'/api/auth').json(); rec('api/auth authed', r.get('authed') is True)
    h=pg.request.get(BASE+'/api/health'); rec('api/health 200 when authed', h.status==200, str(h.status))
    try:
        hj=h.json(); print('HEALTH', json.dumps(hj)[:900])
    except Exception as e: print('health parse', e)
    for r_ in routes:
        resp=pg.goto(BASE+r_); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(500)
        body=pg.inner_text('body')
        bad=('Application error' in body) or ('Something went wrong' in body)
        rec('desktop '+r_, resp.status==200 and not bad and len(body)>20, f'{resp.status} len={len(body)}')
        pg.screenshot(path=f'/tmp/e2e-shots/d{r_.replace("/","_") or "_home"}.png')
    # new in v19: health folds, whiteboard memory tabs, installable manifest
    pg.goto(BASE+'/health'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1500)
    rows=pg.locator('.prov-row'); rec('health has provider groups', rows.count()>=6, str(rows.count()))
    rows.first.click(); pg.wait_for_timeout(500); rec('provider group opens and shows models', pg.locator('.unfold[data-open=true]').first.inner_text().strip()!='')
    pg.goto(BASE+'/whiteboard'); pg.wait_for_load_state('networkidle')
    pg.get_by_role('tab', name='Facts').click(); pg.get_by_label('New fact').fill('e2e fact'); pg.keyboard.press('Enter'); pg.wait_for_timeout(400)
    rec('whiteboard facts tab adds a fact', 'e2e fact' in pg.inner_text('body'))
    m=pg.request.get(BASE+'/manifest.webmanifest').json(); rec('manifest is EDITH with icons', m['name']=='EDITH' and len(m['icons'])>=3)
    for ic in ['icon-192.png','icon-512.png','icon-maskable-512.png']:
        rec('icon '+ic, pg.request.get(f'{BASE}/icons/{ic}').status==200)
    # chat flow
    pg.goto(BASE+'/'); pg.wait_for_load_state('networkidle')
    ta=pg.locator('textarea').first
    rec('composer present', ta.count()>0)
    if ta.count():
        ta.fill('Hello EDITH, reply with the word OK'); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(8000)
        body=pg.inner_text('body'); rec('message shown in chat', 'Hello EDITH' in body)
        pg.screenshot(path='/tmp/e2e-shots/chat_after_send.png')
        print('CHAT BODY TAIL', body[-500:].replace('\n',' | '))
    c.close()
    # mobile + light
    for scheme in ['dark','light']:
        c,pg=ctx(390,844,scheme)
        pg.goto(BASE); pg.wait_for_load_state('networkidle')
        if pg.locator('input[type=password]').count():
            pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
        for r_ in ['/','/agents','/health','/settings','/settings/appearance','/settings/env']:
            pg.goto(BASE+r_); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(400)
            ov=pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            rec(f'mobile {scheme} {r_} no sideways scroll', ov<=2, f'overflow={ov}')
            pg.screenshot(path=f'/tmp/e2e-shots/m_{scheme}{r_.replace("/","_") or "_home"}.png')
        c.close()
    b.close()
print('ERRORS', len(errs))
for e in errs[:25]: print(e)
fails=[r for r in res if not r[1]]; print('SUMMARY', len(res)-len(fails),'pass', len(fails),'fail'); sys.exit(1 if fails else 0)
