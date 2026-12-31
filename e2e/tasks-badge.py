"""E2E: the sidebar counts phone tasks waiting for approval, and a running task says the app can be closed. The task API is faked.
Run with a local server up:  APP_PASSWORD=<pw> python3 e2e/tasks-badge.py"""
import os, json, time
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100'); PW=os.environ['APP_PASSWORD']
ok=True
def rec(n,c):
    global ok; ok=ok and c; print('PASS' if c else 'FAIL', n, flush=True)
rows=[{'taskId':'a','command':'ls','state':'awaiting_approval'},{'taskId':'b','command':'pwd','state':'running','createdAt':int(time.time()*1000)-7200000,'updatedAt':int(time.time()*1000)-180000},{'taskId':'c','command':'id','state':'succeeded','conversationId':'chat1','result':{'stdoutTail':'uid=1'}},{'taskId':'d','command':'false','state':'failed','conversationId':'chat1','executionMode':'build','commandClasses':['read'],'actionSummary':'x'}]
sent=[]
def handle(route):
    if route.request.method=='POST':
        sent.append(json.loads(route.request.post_data)); return route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok':True}))
    last=route.request.url.rstrip('/').split('/')[-1]
    body={'ok':True,'tasks':rows} if last=='tasks' else {'ok':True,'events':[{'key':'e1','at':0,'type':'task.owner_approved'}] if last=='c' else [],'task':next(r for r in rows if r['taskId']==last)}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_context(viewport={'width':1200,'height':800}, permissions=['clipboard-read','clipboard-write']).new_page()
    pg.goto(BASE); pg.wait_for_load_state('networkidle')
    pg.locator('input[type=password]').first.fill(PW); pg.locator('input[type=password]').first.press('Enter'); pg.wait_for_timeout(1500)
    pg.route('**/api/runner/tasks**', handle)
    pg.route('**/api/runner/approvals/**', lambda r: r.fulfill(status=502, content_type='application/json', body=json.dumps({'ok':False,'code':'UNAUTHORIZED','message':'Refused.'})))
    pg.goto(BASE+'/tasks'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1500)
    link=pg.get_by_role('navigation', name='Pages').locator('a[href="/tasks"]').first
    rec('badge shows 1 waiting task', link.inner_text().strip().endswith('1'))
    rec('running task says the app can be closed', pg.get_by_text('You can close the app').count()==1)
    rec('task shows when it was asked and last updated', pg.get_by_text('Asked 2 h ago · last update 3 min ago').count()==1)
    pg.get_by_role('button', name='Approve').click(); pg.wait_for_timeout(500)
    rec('a refused key asks to pair again, not to open the terminal', pg.get_by_text('Pair the phone again').count()==1 and pg.get_by_text('Waiting for your terminal').count()==0)
    pg.get_by_role('button', name='Retry', exact=True).click(); pg.wait_for_timeout(500)
    rec('Retry asks again with the same command and a fixed key', len(sent)==1 and sent[0]['command']=='false' and sent[0]['idempotencyKey']=='retry-d')
    pg.locator('summary', has_text='Steps').click()
    rec('Steps lists what happened', pg.get_by_text('owner approved').count()==1)
    pg.get_by_role('button', name='Copy result').click(); pg.wait_for_timeout(300)
    rec('Copy result puts the output on the clipboard', pg.evaluate('navigator.clipboard.readText()')=='uid=1')
    pg.locator('button.chip', has_text='Dismiss').first.click(); pg.reload(); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(1500)
    rec('dismissed task stays hidden after reload', pg.get_by_label('Phone task').count()==3)
    pg.get_by_role('button', name='Show dismissed (1)').click(); pg.wait_for_timeout(500)
    rec('dismissed task can be shown again', pg.get_by_label('Phone task').count()==4)
    b.close()
raise SystemExit(0 if ok else 1)
