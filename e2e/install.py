"""E2E: Chrome reports no reason why the app cannot be installed. Run with a local server up: python3 e2e/install.py"""
import os
from playwright.sync_api import sync_playwright
BASE=os.environ.get('E2E_BASE','http://localhost:3100')
with sync_playwright() as p:
    ctx=p.chromium.launch_persistent_context('/tmp/pw-install', channel='chromium')
    pg=ctx.new_page(); pg.goto(BASE); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(3000)
    cdp=ctx.new_cdp_session(pg)
    errs=cdp.send('Page.getInstallabilityErrors')['installabilityErrors']
    man=cdp.send('Page.getAppManifest')
    ctx.close()
print('manifest errors:', man['errors']); print('installability errors:', errs)
ok=not errs and not man['errors'] and man['url'].endswith('manifest.webmanifest')
print('PASS' if ok else 'FAIL', 'the app can be installed'); raise SystemExit(0 if ok else 1)
