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
  const height=editor.getByLabel('Card height in rows · Goodnight');
  const card=page.locator('#preview-cards [data-panel-action=night]');
  const pixels=async()=>card.evaluate(el=>el.offsetHeight);
  const measured=[];
  for(const rows of ['0.25','0.5','0.75','']){
    await height.selectOption(rows);
    await page.waitForFunction(value=>document.querySelector('#preview-cards [data-panel-action=night]')?.getAttribute('data-card-rows')===value, rows||null);
    measured.push(await pixels());
  }
  assert.ok(measured[0]>=22);
  assert.ok(measured.every((value,i)=>i===0||measured[i-1]<value),String(measured));
  await height.selectOption('4');
  await height.selectOption('0.25');
  assert.equal(await editor.getByLabel('Minimum card height in px for Goodnight').isDisabled(),true);
  await editor.getByRole('button',{name:'Save Goodnight',exact:true}).click();
  await editor.getByText('Goodnight settings saved. Cast again to apply them.',{exact:true}).waitFor();
  await editor.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByRole('button',{name:'Save panels',exact:true}).click();
  await page.getByText('Panels saved.',{exact:true}).waitFor();
  await page.reload();
  await goodnight.click();
  assert.equal(await editor.locator('#night-note').inputValue(),'Sleep well!\nSee you tomorrow.');
  assert.equal(await editor.getByLabel('Theme after Goodnight').inputValue(),'ocean');
  assert.equal(await height.inputValue(),'0.25');
  await editor.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByRole('button',{name:'Actions',exact:true}).click();
  await page.getByText('Goodnight on this panel',{exact:true}).click();
  assert.equal(await page.locator('#panel-actions #night-note').inputValue(),'Sleep well!\nSee you tomorrow.');
  assert.equal(await page.locator('#night-note').count(),1);
  // Four independent controls occupy one row, both in the editor and on the display.
  await page.locator('#show-design').click();
  await page.locator('#columns').selectOption('2');
  await page.locator('#rows').selectOption('4');
  await page.locator('#show-add').click();
  const names=['Testlampe','Testknap','Stepped fixture fan'];
  for(const name of names){
    await page.locator('#find').fill(name);
    await page.getByRole('button',{name:'Add '+name,exact:true}).click();
  }
  await page.locator('#hide-tools').click();
  for(const name of ['Goodnight',...names]){
    await page.locator('#preview-cards .tile[aria-label="Edit '+name+'"]').click({position:{x:15,y:12}});
    const cardEditor=page.getByRole('dialog',{name:'Edit card: '+name,exact:true});
    await cardEditor.getByLabel('Size for '+name,{exact:true}).selectOption('wide');
    await cardEditor.getByLabel('Card height in rows · '+name,{exact:true}).selectOption('0.25');
    await cardEditor.getByRole('button',{name:'Done',exact:true}).click();
  }
  const compact=page.locator('#preview-cards[data-quarter-grid] > .tile[data-short-card]');
  const checkStack=async cards=>{
    assert.equal(await cards.count(),4);
    const rects=await cards.evaluateAll(els=>els.map(el=>{
      const r=el.getBoundingClientRect();
      return [r.left,r.top,r.width,r.bottom];
    }));
    assert.ok(rects.every(([x, ,width])=>Math.abs(x-rects[0][0])<1&&Math.abs(width-rects[0][2])<1));
    for(let i=1;i<rects.length;i++)assert.ok(rects[i][1]>=rects[i-1][3]);
    const [first]=rects;
    assert.ok(rects[3][3]-first[1]<4.1*(rects[1][1]-first[1]));
  };
  await compact.nth(3).waitFor();
  await checkStack(compact);
  await page.getByRole('button',{name:'Save panels',exact:true}).click();
  await page.getByText('Panels saved.',{exact:true}).waitFor();
  const href=await page.getByRole('link',{name:'Open display',exact:true}).getAttribute('href');
  const display=await browser.newPage({viewport:{width:1024,height:600}});
  await display.goto(new URL(href,page.url()).href);
  const live=display.locator('#cards[data-quarter-grid] > .tile[data-short-card]');
  await live.nth(3).waitFor();
  await checkStack(live);
  await display.setViewportSize({width:390,height:600});
  await checkStack(live);
  await display.close();
  assert.deepEqual(actionRequests,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: edit Goodnight from canvas, save prerequisite, safe two-stage preview, validation, compact height, persistence, shared Actions editor');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
