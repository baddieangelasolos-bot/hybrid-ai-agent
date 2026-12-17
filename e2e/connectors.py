"""E2E: Connectors Mode. @ picker, mention in the chat request, Zapier / Built-In mode switches, per-connection switch. Chat reply is faked.
Run with a local server up:  APP_PASSWORD=<pw> python3 e2e/connectors.py"""
import os, json
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']
ok=True
def rec(n,c,note=''):
    global ok; ok=ok and c; print('PASS' if c else 'FAIL', n, note, flush=True)
def sse(chunks): return ''.join('data: '+json.dumps(c)+'\n\n' for c in chunks)+'data: [DONE]\n\n'
HDR={'content-type':'text/event-stream','x-vercel-ai-ui-message-stream':'v1','cache-control':'no-cache'}
bodies=[]
def handle(route):
    bodies.append(route.request.post_data or '')
    route.fulfill(status=200, headers=HDR, body=sse([{'type':'start'},{'type':'start-step'},{'type':'text-start','id':'a'},{'type':'text-delta','id':'a','delta':'ok'},{'type':'text-end','id':'a'},{'type':'finish-step'},{'type':'finish'}]))
def send(pg, text):
    ta=pg.locator('textarea').first; ta.fill(text); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(2500)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':1200,'height':850}); pg=c.new_page()
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    pg.route('**/api/chat', handle)
    # pretend the Tavily key is set (the local server has no keys), so the Web connection counts as connected
    pg.route('**/api/settings', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok':True,'runtime':{'TAVILY_API_KEY':True},'vercelNames':None,'vercelError':None,'canWrite':False,'driveConfigured':False})) if r.request.method=='GET' else r.continue_())
    pg.goto(BASE+'/'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
    ta=pg.locator('textarea').first
    ta.fill('@'); pg.wait_for_timeout(1200)
    menu=pg.get_by_role('listbox', name='Connections')
    rec('@ opens the connections menu', menu.count()==1)
    rec('menu offers a ready connection (@web needs no key)', '@web' in menu.inner_text(), menu.inner_text()[:80].replace('\n',' | '))
    pg.get_by_role('option').filter(has_text='@web').first.click(); pg.wait_for_timeout(300)
    rec('picking inserts the tag', ta.input_value().startswith('@web '), repr(ta.input_value()))
    ta.fill('@web find news'); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(2500)
    first=bodies[0] if bodies else ''
    rec('chat request carries mentions ["web"]', '"mentions":["web"]' in first)
    rec('chat request carries both modes on', '"builtin":true' in first and '"zapier":true' in first)
    # open Connectors drawer and flip modes
    pg.get_by_role('button', name='Connectors').first.click(); pg.wait_for_timeout(900)
    z=pg.get_by_role('switch', name='Zapier Mode'); bi=pg.get_by_role('switch', name='Built-In Connectors Mode')
    rec('both mode switches exist and start ON', z.count()==1 and bi.count()==1 and z.get_attribute('aria-checked')=='true' and bi.get_attribute('aria-checked')=='true')
    z.click(); pg.wait_for_timeout(300)
    rec('Zapier Mode turns OFF', z.get_attribute('aria-checked')=='false' and 'Zapier is blocked' in pg.inner_text('body'))
    bi.click(); pg.wait_for_timeout(300)
    rec('both off message', 'Both off' in pg.inner_text('body'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    try: pg.get_by_role('button', name='Close').first.click()
    except Exception: pass
    pg.wait_for_timeout(500)
    ta=pg.locator('textarea').first; ta.fill('@'); pg.wait_for_timeout(800)
    menu=pg.get_by_role('listbox', name='Connections')
    rec('with both modes off the menu offers nothing', menu.count()==1 and 'No connection is ready' in menu.inner_text() and '@web' not in menu.inner_text(), menu.inner_text()[:80].replace('\n',' | ') if menu.count() else 'no menu')
    ta.fill('hello'); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(2500)
    last=bodies[-1] if bodies else ''
    rec('request now says builtin:false and zapier:false', '"builtin":false' in last and '"zapier":false' in last)
    pg.reload(); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1500)
    pg.get_by_role('button', name='Connectors').first.click(); pg.wait_for_timeout(900)
    rec('mode switches survive reload', pg.get_by_role('switch', name='Zapier Mode').get_attribute('aria-checked')=='false' and pg.get_by_role('switch', name='Built-In Connectors Mode').get_attribute('aria-checked')=='false')
    b.close()
print('SUMMARY', 'OK' if ok else 'FAILED')
