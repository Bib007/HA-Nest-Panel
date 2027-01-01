const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
 const base=process.env.NEST_BROWSER_URL||'http://127.0.0.1:17843/';
 try{
  const page=await browser.newPage({viewport:{width:1024,height:600}});
  page.setDefaultTimeout(7500);
  const errors=[], actionRequests=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>{
    if(req.method()==='POST' && /\/api\/(?:screen\/night|screen\/lights-off|control)$/.test(new URL(req.url()).pathname))
      actionRequests.push(req.url());
  });
  await page.goto(new URL('builder.html',base).href);
  await page.getByRole('button',{name:'New panel',exact:true}).click();
  await page.getByRole('button',{name:'Design',exact:true}).click();
  await page.getByLabel('Panel name',{exact:true}).fill('Night test');
  await page.getByRole('button',{name:'+ Add card',exact:true}).click();
  await page.getByRole('button',{name:'Place Goodnight',exact:true}).click();
  await page.getByRole('button',{name:'Close panel tools',exact:true}).click();
  const goodnight=page.locator('#preview-cards').getByRole('button',{name:'Edit Goodnight',exact:true});
  await goodnight.click();
  const editor=page.getByRole('dialog',{name:'Edit card: Goodnight',exact:true});
  await editor.getByRole('heading',{name:'Goodnight routine',exact:true}).waitFor();
  assert.equal(await editor.getByLabel('When you tap Goodnight').isDisabled(),true);
  await editor.getByRole('button',{name:'Save panels',exact:true}).click();
  const mode=editor.getByLabel('When you tap Goodnight');
  await mode.selectOption('custom');
  await editor.getByLabel('Search for Goodnight lights').fill('Testlampe');
  await editor.locator('#night-light-options').getByRole('checkbox',{name:'Testlampe',exact:true}).check();
  await editor.getByLabel('Search for windows and doors to check at bedtime').fill('Stuevindue');
  await editor.locator('#night-sensor-options').getByRole('checkbox',{name:'Stuevindue',exact:true}).check();
  await editor.getByRole('button',{name:'Before Goodnight',exact:true}).click();
  await editor.locator('#night-preview-body').getByText('Stuevindue',{exact:true}).waitFor();
  await editor.getByLabel('Theme after Goodnight').selectOption('ocean');
  const note=editor.locator('#night-note');
  await note.fill('Sleep well!\nSee you tomorrow.');
  assert.equal(await editor.locator('.goodnight-message-text').textContent(),'Sleep well!\nSee you tomorrow.');
  assert.equal(await editor.locator('#night-preview-body').getAttribute('data-theme'),'ocean');
  await note.fill('one\ntwo\nthree\nfour\nfive\nsix');
  assert.equal(await editor.getByRole('button',{name:'Save Goodnight',exact:true}).isDisabled(),true);
  await note.fill('Sleep well!\nSee you tomorrow.');
  await editor.getByLabel('Card height in rows · Goodnight').selectOption('3');
  await editor.getByLabel('Compact button height (34 px)').check();
  assert.equal(await editor.getByLabel('Card height in rows · Goodnight').inputValue(),'');
  assert.equal(await editor.getByLabel('Minimum card height in px for Goodnight').inputValue(),'34');
  await editor.getByRole('button',{name:'Save Goodnight',exact:true}).click();
  await editor.getByText('Goodnight settings saved. Cast again to apply them.',{exact:true}).waitFor();
  await editor.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByRole('button',{name:'Save panels',exact:true}).click();
  await page.getByText('Panels saved.',{exact:true}).waitFor();
  await page.reload();
  await goodnight.click();
  assert.equal(await editor.locator('#night-note').inputValue(),'Sleep well!\nSee you tomorrow.');
  assert.equal(await editor.getByLabel('Theme after Goodnight').inputValue(),'ocean');
  assert.equal(await editor.getByLabel('Compact button height (34 px)').isChecked(),true);
  await editor.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByRole('button',{name:'Actions',exact:true}).click();
  await page.getByText('Goodnight on this panel',{exact:true}).click();
  assert.equal(await page.locator('#panel-actions #night-note').inputValue(),'Sleep well!\nSee you tomorrow.');
  assert.equal(await page.locator('#night-note').count(),1);
  assert.deepEqual(actionRequests,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: edit Goodnight from canvas, save prerequisite, safe two-stage preview, validation, compact height, persistence, shared Actions editor');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
