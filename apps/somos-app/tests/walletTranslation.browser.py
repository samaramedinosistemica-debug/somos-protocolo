"""Browser regression: translation-aware wallet connection, no signing or chain writes.
Run: python3 tests/walletTranslation.browser.py (requires Playwright).
"""
import asyncio
import os
from pathlib import Path
from playwright.async_api import async_playwright

INIT=r"""
(() => {
 window.auditWalletCalls={connect:0,disconnect:0,sign:0};
 for (const [name,address,last] of [['Audit A (MOCK)','11111111111111111111111111111111',0],['Audit B (MOCK)','11111111111111111111111111111112',1]]) {
  const listeners=new Set(); let connected=false;
  const publicKey=new Uint8Array(32);publicKey[31]=last;
  const account={address,publicKey,chains:['solana:devnet'],features:['solana:signTransaction']};
  const wallet={version:'1.0.0',name,icon:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',chains:['solana:devnet'],get accounts(){return connected?[account]:[];},features:{
   'standard:connect':{version:'1.0.0',connect:async()=>{window.auditWalletCalls.connect++;connected=true;for(const f of listeners)f({accounts:[account]});return {accounts:[account]};}},
   'standard:disconnect':{version:'1.0.0',disconnect:async()=>{window.auditWalletCalls.disconnect++;connected=false;for(const f of listeners)f({accounts:[]});}},
   'standard:events':{version:'1.0.0',on:(event,listener)=>{if(event==='change')listeners.add(listener);return ()=>listeners.delete(listener);}},
   'solana:signTransaction':{version:'1.0.0',supportedTransactionVersions:['legacy',0],signTransaction:async()=>{window.auditWalletCalls.sign++;throw Error('Signing forbidden in read-only audit');}}
  }};
  const register=api=>api.register(wallet);
  window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:register}));
  window.addEventListener('wallet-standard:app-ready',event=>register(event.detail));
 }
})();
"""

TRANSLATE = r"""(selector) => {
 const element=document.querySelector(selector);
 if (!element) throw Error('Translation target is missing');
 const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
 const nodes=[];
 while(walker.nextNode()) nodes.push(walker.currentNode);
 for(const node of nodes) {
  if (!node.textContent.trim() || node.parentElement.closest('[translate="no"],.notranslate')) continue;
  const replacement=document.createElement('font');
  replacement.textContent=node.textContent;
  node.parentNode.replaceChild(replacement,node);
 }
}"""

async def main():
 screenshots=Path('/tmp/browser/wallet-translation')
 screenshots.mkdir(parents=True,exist_ok=True)
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page()
  errors=[]
  page.on('pageerror',lambda error: errors.append(str(error)))
  await page.add_init_script(INIT)
  await page.goto(os.environ.get('SOMOS_TEST_URL','http://localhost:8080'),wait_until='domcontentloaded')
  await page.get_by_role('button',name='Select Wallet',exact=True).click()
  await page.evaluate(TRANSLATE,'.wallet-adapter-button-trigger')
  await page.get_by_role('button',name='Audit A (MOCK)').click()
  await page.get_by_role('heading',name='SOMOS PROTOCOL',exact=True).wait_for()
  await page.get_by_role('button',name='Admin',exact=True).click()
  await page.get_by_text('11111111111111111111111111111111',exact=True).wait_for()
  await page.evaluate(TRANSLATE,'body')
  for name in ['Mobile','Demo Split','Admin']:
   await page.get_by_role('button',name=name,exact=True).click()
   await page.get_by_role('heading',name='SOMOS PROTOCOL',exact=True).wait_for()
  await page.screenshot(path=str(screenshots/'connected.png'))
  await page.locator('.wallet-adapter-button-trigger').click()
  await page.get_by_text('Disconnect',exact=True).click()
  await page.get_by_role('button',name='Select Wallet',exact=True).wait_for()
  await page.get_by_role('button',name='Select Wallet',exact=True).click()
  await page.get_by_role('button',name='Audit B (MOCK)').click()
  await page.get_by_text('11111111111111111111111111111112',exact=True).wait_for()
  await page.screenshot(path=str(screenshots/'reconnected.png'))
  calls=await page.evaluate('window.auditWalletCalls')
  assert calls == {'connect':2,'disconnect':1,'sign':0}, calls
  assert not errors, errors
  print('PASS: translation-aware connect, all views, disconnect and reconnect; no signatures or runtime errors')
  await browser.close()

asyncio.run(main())
