const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome",args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:600}});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(process.env.NEST_GRID_TEST_BASE||"http://127.0.0.1:17843/builder.html");
  await page.getByRole("button",{name:"New panel",exact:true}).click();
  await page.locator("#show-design").click();
  await page.getByLabel("Panel name",{exact:true}).fill("Pinned test");
  await page.locator("#columns").selectOption("6");
  await page.locator("#rows").selectOption("4");
  await page.getByText("Clock and night display",{exact:true}).click();
  await page.getByLabel("Clock position",{exact:true}).selectOption("right");
  await page.getByLabel("Top bar date",{exact:true}).selectOption("iso");
  await page.getByLabel("Extra text in top bar",{exact:true}).fill("Upstairs");
  await page.locator('#preview-frame header[data-clock-position="right"] time').waitFor();
  assert.match(await page.locator("#preview-frame time").innerText(),/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(await page.locator("#preview-frame .panel-header-note").innerText(),"Upstairs");
  await page.locator("#show-add").click();
  for(const name of ["Testtemperatur","Testlampe"]){
   await page.locator("#find").fill(name);
   await page.getByRole("button",{name:"Add "+name,exact:true}).click();
  }
  await page.locator("#hide-tools").click();
  const visual=page.getByRole("region",{name:"Preview",exact:true});
  const tile=visual.locator('.tile[data-edit-index][aria-label="Edit Testtemperatur"]');
  await tile.waitFor();
  const blank=visual.locator('[data-grid-cell="2:2"]');
  await tile.dragTo(blank);
  const pinned=()=>tile.evaluate(el=>[el.style.getPropertyValue("--grid-row"),el.style.getPropertyValue("--grid-column")]);
  await page.waitForFunction(()=>document.querySelector('#visual-stage [data-edit-index="0"]').style.getPropertyValue("--grid-row")==="2");
  assert.deepEqual(await pinned(),["2","2"]);
  await tile.click();
  const edit=page.getByRole("dialog",{name:"Edit card: Testtemperatur",exact:true});
  await edit.getByLabel("Size for Testtemperatur").selectOption("span4");
  await edit.getByLabel("Card height in rows · Testtemperatur").selectOption("4");
  await edit.getByLabel("Position: row · Testtemperatur").fill("1");
  await edit.getByLabel("Position: column · Testtemperatur").fill("1");
  await edit.getByRole("button",{name:"Place card",exact:true}).click();
  await page.locator("#status").getByText("The card won’t fit there. Choose an empty position.").waitFor();
  await edit.getByRole("button",{name:"Done",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#visual-stage [data-edit-index="0"]')?.style.getPropertyValue("--grid-width")==="4");
  assert.deepEqual(await pinned(),["2","2"]);
  await page.getByRole("button",{name:"Save panels",exact:true}).click();
  await page.getByText("Panels saved.").waitFor();
  const href=await page.getByRole("link",{name:"Open display",exact:true}).getAttribute("href");
  const screen=await browser.newPage({viewport:{width:1024,height:600}});
  await screen.goto(new URL(href,page.url()).href);
  const live=screen.locator('#cards [data-size="span4"]');
  await live.waitFor();
  const top=screen.locator('#panel-content header[data-clock-position="right"]');
  await top.locator("time").waitFor();
  assert.match(await top.locator("time").innerText(),/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(await top.locator(".panel-header-note").innerText(),"Upstairs");
  assert.deepEqual(await live.evaluate(el=>["--grid-row","--grid-column","--grid-width","--grid-height"].map(key=>el.style.getPropertyValue(key))),["2","2","4","4"]);
  await screen.setViewportSize({width:390,height:600});
  assert.equal(await live.evaluate(el=>getComputedStyle(el).gridColumnStart),"1");
  assert.deepEqual(errors,[]);
  console.log("PASS free card placement, resize, overlap guard and mobile fallback");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
