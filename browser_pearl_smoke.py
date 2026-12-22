"""Run a signed-in Pearl session against an isolated local TradeIntel instance.
Requires Playwright and Chromium. No market keys or existing database are used.
"""
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import requests
from playwright.sync_api import sync_playwright
from browser_support import navigate


def run(base, password):
    assert requests.get(base + '/version', timeout=3).json()['version'] == '8.2.0'
    assert requests.get(base + '/api/watch', timeout=3).status_code == 401
    assert requests.get(base + '/ui/pearl.js', allow_redirects=False, timeout=3).status_code == 303
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,
                                    args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1366, 'height': 900})
        page.set_default_timeout(6000)
        page.on('pageerror',lambda e: errors.append(e.stack or str(e)))
        page.on('response',lambda r: errors.append((r.status, r.url)) if r.status>=500 or r.status==404 else None)
        page.goto(base)
        page.locator('[name=username]').fill('trader')
        page.locator('[name=password]').fill(password)
        page.locator('form button').click()
        page.wait_for_url(base+'/')
        page.wait_for_selector('#favorite:enabled')
        def api(path):
            r = page.request.get(base+'/api/'+path)
            assert r.ok, r.status
            return r.json()
        assert api('watch') == []
        page.locator('#favorite').click()
        page.locator('[data-row="0"]').wait_for()
        assert api('watch')[0]['enabled']==0
        page.locator('#favorite').click()
        page.locator('[data-row="0"]').wait_for(state='detached')
        assert api('watch')==[]
        page.locator('#addTicker').click()
        page.locator('#addSymbol').fill('NVDA')
        page.locator('#addExchange').fill('NASDAQ')
        page.locator('#addForm button.primary').click()
        page.locator('[data-row="0"]').click()
        assert 'NVDA' in page.locator('#instrument').text_content()
        page.locator('#setAlert').click()
        assert page.locator('#direction').input_value()=='at_above'
        page.locator('#alertEnableLive').uncheck()
        page.locator('#target').fill('122.50')
        page.locator('#alertForm .primary').click()
        remove = page.locator('#alertRows .holdRemove')
        remove.wait_for()
        alert = api('price-alerts')[0]
        assert (alert['symbol'],alert['target'],alert['exchange'])==('NVDA',122.50,'NASDAQ')
        remove.click()
        assert len(api('price-alerts'))==1
        remove.hover()
        page.mouse.down()
        page.wait_for_timeout(1000)
        page.mouse.up()
        remove.wait_for(state='detached')
        assert api('price-alerts')==[]
        print('Sign-in, favorites, price alert creation, tap cancellation and hold removal passed.')
        navigate(page,'settings')
        page.locator('[data-accent="1"]').click()
        page.locator('[data-check="motion"]').click()
        page.reload()
        page.locator('[data-row="0"]').wait_for()
        assert page.locator('body.blue.quiet').count()==1
        assert 'NVDA' in page.locator('#instrument').text_content()
        for width in (1366, 390, 320):
            page.set_viewport_size({'width':width, 'height':844})
            for tab in ('overview','charts','news','alerts','portfolio','discover','simulator','settings','resources'):
                navigate(page,tab)
                page.locator('#'+tab).wait_for()
                page.wait_for_timeout(180)
                if page.evaluate('document.documentElement.scrollWidth>innerWidth+1'):
                    print(page.evaluate("""()=>[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(e=>[e.id,e.className,e.getBoundingClientRect().right])"""))
                    errors.append(('overflow',width,tab))
            print('Navigation at',width,'px checked.')
        assert not page.locator('#backtest,[data-tab=backtest]').count()
        page.locator('#profile').click()
        page.locator('form[action="/logout"] button').click()
        page.wait_for_url(base+'/login')
        assert page.request.get(base+'/api/watch').status==401
        assert not errors,errors
        browser.close()
        print('Settings, persistence, responsive navigation and logout passed.')


def serve(run):
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        base='http://localhost:'+str(port)
        env=dict(os.environ,DB_PATH=str(Path(tmp)/'new.db'),PYTHON_DOTENV_DISABLED='1',
                 APP_PASSWORD=secrets.token_urlsafe(24),OPENAI_API_KEY='',FINNHUB_API_KEY='',
                 TWELVE_DATA_API_KEY='',TELEGRAM_CHAT_ID='',TELEGRAM_BOT_TOKEN='',
                 ALPACA_API_KEY='',ALPACA_API_SECRET='')
        server=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--host','127.0.0.1',
                                 '--port',str(port),'--log-level','warning'],env=env,
                                cwd=Path(__file__).resolve().parent)
        try:
            for _ in range(150):
                if server.poll() is not None:
                    raise RuntimeError('TradeIntel stopped during startup')
                try:
                    if requests.get(base+'/version',timeout=1).ok:break
                except requests.ConnectionError:time.sleep(.15)
            run(base, env['APP_PASSWORD'])
        finally:
            server.terminate()
            server.wait(timeout=15)

if __name__=='__main__':
    serve(run)
