const { chromium }=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
   const page=await browser.newPage({viewport:{width:1024,height:600}});
   page.setDefaultTimeout(7500);
   const errors=[];
   page.on('pageerror', e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:17843/builder.html');
   await page.getByRole('button',{name:'Nyt panel'}).click();
   await page.getByLabel('Panelnavn').fill('Testværelse');
   await page.getByLabel('Find en entitet').fill('temperatur');
   await page.getByLabel('Tilføj felt').selectOption('sensor.test');
   await page.getByRole('button',{name:'Tilføj',exact:true}).click();
   await page.getByLabel('Navn for Testtemperatur').fill('Rumtemperatur');
   await page.getByLabel('Fane for Testtemperatur').selectOption('Klima');
   await page.getByLabel('Tema').selectOption('night');
   await page.getByRole('button',{name:'Gem paneler'}).click();
   await page.getByText('Panelerne er gemt.').waitFor();
   await page.getByRole('link',{name:'Åbn visning'}).click();
   await page.getByRole('heading',{name:'Testværelse'}).waitFor();
   await page.getByText('21.2 °C').waitFor();
   assert.equal(await page.locator('body').getAttribute('data-theme'),'night');
   assert.equal(await page.getByRole('button',{name:'Klima'}).getAttribute('aria-pressed'),'true');
   await page.goto('http://127.0.0.1:17843/builder.html');
   const persistedLabel=page.getByLabel('Navn for Testtemperatur');
   await persistedLabel.waitFor();
   assert.equal(await persistedLabel.inputValue(),'Rumtemperatur');
   await page.getByRole('button',{name:'Nyt panel'}).click();
   await page.getByLabel('Panelnavn').fill('Andet rum');
   await page.getByRole('button',{name:'Gem paneler'}).click();
   await page.getByText('Panelerne er gemt.').waitFor();
   await page.getByLabel('Gemt panel').selectOption({label:'Testværelse'});
   assert.equal(await page.getByLabel('Panelnavn').inputValue(),'Testværelse');
   assert.deepEqual(errors,[]);
   console.log('PASS 1024 × 600: create profile, label, assign tab, theme, save, open live display, reload and switch between profiles.');
 } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
