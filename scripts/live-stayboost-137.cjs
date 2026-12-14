const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const button=(p,name)=>p.getByRole('button',{name,exact:typeof name==='string'});
const amount=async el=>Number((await el.innerText()).replace(/\D/g,''));
const base='https://stayboost.se';
async function cookies(page){
  const btn=button(page,'Endast nödvändiga');
  try{await btn.waitFor({state:'visible',timeout:3000})}catch{return}
  await btn.click();
  await btn.waitFor({state:'hidden'});
}
async function overflow(page){
  const [w,s]=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
  assert.ok(s<=w+1,'Horizontal overflow '+s+' / '+w);
}
async function sales(page){
  const r=await page.goto(base,{waitUntil:'domcontentloaded'});
  assert.equal(r.status(),200);
  const title=page.locator('h1');
  console.log('QA heading',await title.innerText());
  assert.match(await title.innerText(),/Låt gästerna boka direkt hos dig/);
  const widget=page.locator('.sales-booking-preview');
  await widget.waitFor();
  await page.waitForLoadState('load');
  await cookies(page);
  await overflow(page);
  const select=widget.locator('select'), total=widget.locator('.sales-preview-total strong');
  const tents=widget.locator('.sales-unit-picker button');
  assert.equal(await tents.count(),3);
  for(const tent of await tents.all()){
    await tent.click();
    const label=(await tent.innerText()).trim();
    await widget.getByRole('img',{name:label,exact:true}).waitFor();
    assert.equal(await amount(total),2*await amount(widget.locator('.sales-preview-stay strong')));
    console.log('QA example',label,await amount(total));
  }
  await select.selectOption('3');
  const three=3*await amount(widget.locator('.sales-preview-stay strong'));
  assert.equal(await amount(total),three);
  await widget.locator('summary').click();
  const extra=widget.locator('label').filter({hasText:/sen utcheckning/i});
  const price=await amount(extra.locator('b'));
  await extra.locator('strong').click();
  assert.equal(await amount(total),three+price);
  console.log('QA example 3 nights',three,'with extra',await amount(total));
  await extra.locator('strong').click();
  assert.equal(await amount(total),three);
  await widget.getByRole('link',{name:/Prova med egna datum/}).click();
  await page.waitForURL(/\/produkten\/boka/);
  await button(page,'Nästa månad').waitFor();
}
async function gallery(frame, page){
  const mobile=page.viewportSize().width<600;
  await page.waitForTimeout(1000);
  await button(frame,/Se alla bilder och läs mer/).first().click();
  const dialog=frame.getByRole('dialog');
  await dialog.waitFor();
  const close=button(dialog,/Close|Stäng/);
  const next=button(dialog,'Nästa bild');
  await page.waitForTimeout(950);
  await next[mobile?'tap':'click']();
  const scroller=dialog.locator('.sb-tent-scroll');
  await scroller.evaluate(el=>el.scrollTop=el.scrollHeight);
  await page.waitForTimeout(900);
  await close[mobile?'tap':'click']({trial:true});
  await page.waitForTimeout(300);
  const rect=await close.boundingBox();
  console.log('QA close button',JSON.stringify(rect));
  assert.ok(rect&&rect.y>=0&&rect.y+rect.height<=844);
  console.log('QA in front',await page.evaluate(({x,y,width,height})=>document.elementFromPoint(x+width/2,y+height/2)?.tagName,rect));
  await close[mobile?'tap':'click']();
  try{await dialog.waitFor({state:'hidden',timeout:2200}); console.log('QA closed by',mobile?'touch':'mouse')}
  catch{
    console.error('QA close missed',await close.boundingBox());
    await close.click();
    if(await dialog.isVisible())await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    process.exitCode=1;
  }
}
const dates=async frame=>{
  const first=frame.locator('button[data-iso="2027-06-04"]');
  for(let i=0;i<7&&!await first.isVisible();i++)await button(frame,'Nästa månad').click();
  await first.click();
  await frame.locator('button[data-iso="2027-06-06"]').click();
  await frame.getByText(/2 nätter.*kr/i).first().waitFor();
};
async function showcase(page){
  await page.goto(base+'/boka/anlaggning-c96440?view=stay&lang=sv',{waitUntil:'domcontentloaded'});
  const intro=page.locator('.sb-showcase');
  await intro.waitFor();
  await cookies(page);
  await overflow(page);
  assert.equal(await intro.locator('select option').count(),3);
  console.log('QA guest titles',await intro.locator('select option').allTextContents());
  await gallery(page,page);
  await button(intro,/Se datum och pris/).click();
  await dates(page);
  const other=await intro.locator('select option:not(:checked)').first().getAttribute('value');
  await intro.locator('select').selectOption(other);
  console.log('QA switched',await intro.locator('h3').innerText());
  await button(intro,'Alla boenden').click();
  const show=button(page,'Visa lediga boenden').first();
  assert.ok(await show.isEnabled());
  await show.click();
  await button(page,/Välj: Tält/).first().waitFor();
  assert.equal(await button(page,/Välj: Tält/).count(),3);
}
async function embedded(page){
  await page.goto('https://goglampingsweden.se/#boka',{waitUntil:'domcontentloaded'});
  await cookies(page);
  const frame=page.frameLocator('iframe[title="Boka Bergs Slussar Glamping"]');
  await button(frame,'Nästa månad').waitFor();
  await overflow(page);
  await dates(frame);
  const bar=button(page,'Visa lediga boenden');
  if(await bar.isVisible())await bar.click();
  else await button(frame,'Visa lediga boenden').click();
  const tents=button(frame,/Välj: Tält/);
  await tents.first().waitFor();
  assert.equal(await tents.count(),3);
  const prices=await frame.locator('article strong').allInnerTexts();
  console.log('QA live prices',prices.filter(t=>t.includes('kr')));
  assert.equal(prices.filter(t=>/3\s*990\s*kr/.test(t)).length,3);
  await gallery(frame,page);
  await page.waitForTimeout(800);
  await tents.first().click();
  const body=frame.locator('body');
  await frame.getByText(/Sen utcheckning/i).first().waitFor();
  assert.doesNotMatch(await body.innerText(),/frukost/i);
  await page.waitForTimeout(950);

  await button(frame,/Lägg till: Sen utcheckning/i).first().click();
  await frame.getByText(/4\s*390\s*kr/).first().waitFor({state:'attached'});
  await button(frame,/Minska: Sen utcheckning/i).first().click();
  await frame.getByText(/3\s*990\s*kr/).first().waitFor({state:'attached'});
  console.log('QA live extra 3990 -> 4390 -> 3990, no breakfast');
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const [test,mobile] of [[sales,true],[showcase,true],[embedded,true],[sales,false],[showcase,false],[embedded,false]]){
      console.log('QA test',test.name,mobile?'mobile':'desktop');
      const page=await browser.newPage({locale:'sv-SE',timezoneId:'Europe/Stockholm',viewport:{width:mobile?390:1440,height:844},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
      page.setDefaultTimeout(11000);
      await page.route(/stripe\.com\/|\/(create-booking|create-checkout|payment-action|stripe-checkout)(\/|$|\?)/i,r=>r.abort());
      try{await test(page);console.log('QA passed',test.name)}
      catch(err){
        console.error('QA failed',test.name,err.message.slice(0,600),err.stack.split('\n').filter(l=>l.includes('.cjs:')).slice(-3));
        console.log('QA current labels',(await page.locator('body').innerText({timeout:2000}).catch(()=>'')).slice(0,300));
        for(const f of page.frames().filter(f=>f.url().startsWith(base+'/boka/'))) console.log('QA guest labels',(await f.locator('body').innerText({timeout:2000}).catch(()=>'')).slice(-450));
        process.exitCode=1;
      }finally{await page.close()}
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});