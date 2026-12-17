"""E2E: Local Brain card on /health. Off = no check made; On = status + model list; chat request carries the setting. The local endpoint and the chat reply are faked.
Run with a local server up:  APP_PASSWORD=<pw> python3 e2e/local-brain.py"""
import os, json
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']
ok=True
def rec(n,c,note=''):
    global ok; ok=ok and c; print('PASS' if c else 'FAIL', n, note, flush=True)
def sse(chunks): return ''.join('data: '+json.dumps(c)+'\n\n' for c in chunks)+'data: [DONE]\n\n'
HDR={'content-type':'text/event-stream','x-vercel-ai-ui-message-stream':'v1','cache-control':'no-cache'}
bodies=[]; checks=[]
state={'online':True}
def chat(route):
    bodies.append(route.request.post_data or '')
    route.fulfill(status=200, headers=HDR, body=sse([{'type':'start'},{'type':'start-step'},{'type':'text-start','id':'a'},{'type':'text-delta','id':'a','delta':'ok'},{'type':'text-end','id':'a'},{'type':'finish-step'},{'type':'finish'}]))
def local(route):
    checks.append(1)
    body={'configured':True,'online':True,'models':['llama3.2:3b','qwen2.5:7b']} if state['online'] else {'configured':True,'online':False,'models':[],'reason':'Your computer is not answering (off, asleep or the tunnel is down).'}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':800}); pg=c.new_page()
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    pg.route('**/api/chat', chat); pg.route('**/api/health/local', local)
    pg.goto(BASE+'/health'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1500)
    sw=pg.get_by_role('switch', name='Local Brain')
    rec('Local Brain switch exists, starts OFF', sw.count()==1 and sw.get_attribute('aria-checked')=='false')
    rec('OFF text says cloud only', 'never contacts your computer' in pg.inner_text('body'))
    rec('OFF: the local endpoint was NOT checked', len(checks)==0, f'checks={len(checks)}')
    sw.click(); pg.wait_for_timeout(1200)
    rec('ON: status checked and shows Online', len(checks)>=1 and 'Online.' in pg.inner_text('body'))
    rec('found models offered', pg.get_by_role('button', name='+ llama3.2:3b').count()==1)
    pg.get_by_role('button', name='+ llama3.2:3b').click(); pg.wait_for_timeout(300)
    pg.get_by_label('Local model name').fill('qwen2.5:7b'); pg.get_by_role('button', name='Add', exact=True).click(); pg.wait_for_timeout(300)
    rec('both models added as chips', pg.get_by_role('button', name='Remove llama3.2:3b').count()==1 and pg.get_by_role('button', name='Remove qwen2.5:7b').count()==1)
    pg.get_by_label('Local model name').fill('bad name!')
    rec('invalid name cannot be added', pg.get_by_role('button', name='Add', exact=True).is_disabled())
    state['online']=False
    pg.get_by_role('button', name='Check again').click(); pg.wait_for_timeout(800)
    rec('offline is explained and cloud fallback is promised', 'not answering' in pg.inner_text('body') and 'cloud models' in pg.inner_text('body'))
    pg.goto(BASE+'/'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
    pg.locator('textarea').first.fill('hi'); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(2500)
    last=bodies[-1] if bodies else ''
    rec('chat request carries Local Brain ON + both models', '"localBrain":{"enabled":true,"models":["llama3.2:3b","qwen2.5:7b"]}' in last, last[last.find('localBrain'):][:90] if last else 'no request')
    pg.goto(BASE+'/health'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1200)
    rec('setting survives reload', pg.get_by_role('switch', name='Local Brain').get_attribute('aria-checked')=='true')
    pg.get_by_role('switch', name='Local Brain').click(); pg.wait_for_timeout(300)
    n=len(checks); pg.wait_for_timeout(800)
    rec('turning it OFF again stops checking', len(checks)==n)
    b.close()
print('SUMMARY', 'OK' if ok else 'FAILED')
