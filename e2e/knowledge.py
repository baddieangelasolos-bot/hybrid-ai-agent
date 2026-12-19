"""E2E: Knowledge. Add a pasted document (keyword-only when no embedding key works, smart search when one does), the right passage travels with a
question, switch off / delete stop it. Embedding endpoint and chat reply are faked.  Run: APP_PASSWORD=<pw> python3 e2e/knowledge.py"""
import os, json
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']
ok=True
def rec(n,c,note=''):
    global ok; ok=ok and c; print('PASS' if c else 'FAIL', n, note, flush=True)
def sse(chunks): return ''.join('data: '+json.dumps(c)+'\n\n' for c in chunks)+'data: [DONE]\n\n'
HDR={'content-type':'text/event-stream','x-vercel-ai-ui-message-stream':'v1','cache-control':'no-cache'}
bodies=[]; embed={'on':False}; embed_calls=[]
def chat(route):
    bodies.append(route.request.post_data or '')
    route.fulfill(status=200, headers=HDR, body=sse([{'type':'start'},{'type':'start-step'},{'type':'text-start','id':'a'},{'type':'text-delta','id':'a','delta':'ok'},{'type':'text-end','id':'a'},{'type':'finish-step'},{'type':'finish'}]))
def emb(route):
    req=json.loads(route.request.post_data or '{}'); embed_calls.append(req.get('kind'))
    if not embed['on']: return route.fulfill(status=503, content_type='application/json', body=json.dumps({'ok':False,'error':'No embedding key is set.'}))
    route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok':True,'provider':'gemini','model':'x','dims':3,'vectors':[[1,0,0] for _ in req['texts']]}))
DOC='The Pro plan costs 20 dollars per month and includes priority support.\n\nEnterprise customers get a custom quote and a dedicated account manager.\n\nThe office is closed on public holidays.'
def send(pg, text):
    pg.goto(BASE+'/'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(600)
    pg.locator('textarea').first.fill(text); pg.get_by_role('button', name='Send').click(); pg.wait_for_timeout(2500)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':1100,'height':850}); pg=c.new_page()
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    pg.route('**/api/chat', chat); pg.route('**/api/embed', emb)
    pg.goto(BASE+'/knowledge'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
    rec('Knowledge page opens, empty', 'Nothing yet' in pg.inner_text('body'))
    pg.get_by_label('Document title').fill('Price list'); pg.get_by_label('Document text').fill(DOC)
    pg.get_by_role('button', name='Add text').click(); pg.wait_for_timeout(2500)
    body=pg.inner_text('body')
    rec('added; no embedding key = honest keyword-only note', 'Price list' in body and 'keyword search' in body, body[body.find('Your documents'):][:120].replace('\n',' | '))
    send(pg, 'how much does the pro plan cost per month')
    first=bodies[-1] if bodies else ''
    rec('question carries the matching passage', '"knowledge":[{"title":"Price list"' in first and 'Pro plan costs 20 dollars' in first)
    send(pg, 'zebra giraffe')
    rec('unrelated question carries no passages', '"knowledge":[]' in bodies[-1])
    # smart search
    embed['on']=True
    pg.goto(BASE+'/knowledge'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(600)
    pg.get_by_label('Document title').fill('Second'); pg.get_by_label('Document text').fill('The warranty covers two years of repairs for manufacturing faults only.')
    pg.get_by_role('button', name='Add text').click(); pg.wait_for_timeout(2500)
    rec('with a working key the new document gets smart search', 'smart search (gemini)' in pg.inner_text('body'))
    n=len(embed_calls); send(pg, 'what does the warranty cover')
    rec('question was embedded as a query and warranty passage sent', 'query' in embed_calls[n:] and 'warranty covers two years' in bodies[-1])
    # switch off
    pg.goto(BASE+'/knowledge'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(600)
    pg.get_by_role('switch', name='Use Knowledge in chats').click(); pg.wait_for_timeout(300)
    send(pg, 'how much does the pro plan cost per month')
    rec('switched off: nothing is sent', '"knowledge":[]' in bodies[-1])
    # delete
    pg.goto(BASE+'/knowledge'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(600)
    pg.get_by_role('button', name='Remove Price list').click(); pg.wait_for_timeout(800)
    rec('document can be removed', 'Price list' not in pg.inner_text('body'))
    b.close()
print('SUMMARY', 'OK' if ok else 'FAILED')
