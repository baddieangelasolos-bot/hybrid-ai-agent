"""E2E: saveMemoryFact is run by the browser: it saves, reads back, and only then sends the real result to the model (2nd /api/chat call). The chat reply is faked.
Run with a local server up:  APP_PASSWORD=<pw> python3 e2e/memory-save.py"""
import os, json
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']
ok=True
def rec(n,c,note=''):
    global ok; ok=ok and c; print('PASS' if c else 'FAIL', n, note, flush=True)
def sse(chunks): return ''.join('data: '+json.dumps(c)+'\n\n' for c in chunks)+'data: [DONE]\n\n'
HDR={'content-type':'text/event-stream','x-vercel-ai-ui-message-stream':'v1','cache-control':'no-cache'}
calls=[]
def handle(route):
    body=route.request.post_data or ''
    calls.append(body)
    if len(calls)==1:
        out=sse([{'type':'start'},{'type':'start-step'},{'type':'tool-input-available','toolCallId':'t1','toolName':'saveMemoryFact','input':{'fact':'Prefers answers in short Bangla','tag':'preference'}},{'type':'finish-step'},{'type':'finish'}])
    else:
        out=sse([{'type':'start'},{'type':'start-step'},{'type':'text-start','id':'a'},{'type':'text-delta','id':'a','delta':'Saved.'},{'type':'text-end','id':'a'},{'type':'finish-step'},{'type':'finish'}])
    route.fulfill(status=200, headers=HDR, body=out)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':800}); pg=c.new_page()
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    pg.route('**/api/chat', handle)
    pg.goto(BASE+'/'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
    pg.locator('textarea').first.fill('remember I like short Bangla'); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(5000)
    rec('chat continued by itself after the browser-run tool (2 requests)', len(calls)==2, f'calls={len(calls)}')
    second=calls[1] if len(calls)>1 else ''
    rec('2nd request carries the REAL result saved:true + storedOn', '"saved":true' in second and 'storedOn' in second, '')
    rec('final text shown', 'Saved.' in pg.inner_text('body'))
    pg.goto(BASE+'/whiteboard'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
    try: pg.get_by_role('tab', name='Facts').click()
    except Exception:
        pg.get_by_text('Facts', exact=True).first.click()
    pg.wait_for_timeout(800)
    rec('fact visible on Whiteboard > Facts', 'short Bangla' in pg.inner_text('body'))
    body=pg.inner_text('body')
    rec('fact shows its category and who saved it', 'Preference' in body and 'saved by EDITH' in body)
    b.close()
print('SUMMARY', 'OK' if ok else 'FAILED')
