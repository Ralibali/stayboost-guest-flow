const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const button=(p,name)=>p.getByRole('button',{name,exact:typeof name==='string'});
const amount=async el=>Number((await el.innerText()).replace(/\D/g,''));
const base='http://127.0.0.1:4187';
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
async function snap(page, name, widget) {
  const width=page.viewportSize().width;
  if(![390,1440].includes(width))return;
  const data = (await (widget||page).screenshot({type:'jpeg',quality:68, animations:'disabled'})).toString('base64');
  for(const part of data.match(/.{1,6400}/g))console.log('DEMOIMG'+name+width+' '+part);
}
async function settings(page){
  const btn=button(page,'Cookieinställningar');
  assert.equal(await btn.count(),1);
  assert.equal(await btn.evaluate(el=>!!el.closest('footer')),true);
  await btn.click();
  const dialog=page.getByRole('dialog',{name:'Valfri statistik.'});
  await dialog.waitFor();
  await button(dialog,'Endast nödvändiga').click();
  await dialog.waitFor({state:'hidden'});
  console.log('QA cookie settings reopened from footer');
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
  await page.evaluate(()=>document.fonts.ready);
  await snap(page,'home');
  if (page.viewportSize().width===390)await snap(page,'example',widget);
  await settings(page);
  const total=widget.locator('.preview-price-amount'),tents=widget.locator('.mini-tent-grid button');
  assert.equal(await tents.count(),3);
  const controls=await widget.locator('button, a').evaluateAll(nodes=>nodes.map(el=>[el.innerText.replace(/\n/g," "),el.offsetHeight,el.scrollWidth-el.clientWidth]));
  console.log('QA sizes',JSON.stringify(controls));
  assert.ok(controls.every(c=>c[1]>=44 && c[2]<=1),'Short or clipped control');
  let price=0;
  for(const tent of await tents.all()){
    await tent.click();
    const label=(await tent.locator('.mini-tent-name').innerText()).trim();
    const picture=widget.getByRole('img',{name:label,exact:true});
    await picture.waitFor();
    await picture.evaluate(el=>el.decode());
    price=await amount(tent.locator('.mini-tent-meta'));
    assert.equal(await amount(total),2*price);
    console.log('QA example',label,await amount(total));
  }
  for(const n of [1,3,2]){
    await widget.locator('.mini-night-btn').nth(n-1).click();
    assert.equal(await amount(total),n*price);
  }
  let sum=2*price;
  for(const extra of await widget.locator('.mini-addon-btn').all()){
    await extra.click();
    sum+=await amount(extra.locator('.mini-addon-price'));
    assert.equal(await amount(total),sum);
  }
  await overflow(page);
  await widget.getByRole('link',{name:/Prova med egna datum/}).click();
  await page.waitForURL(/\/produkten\/boka/);
  await button(page,'Nästa månad').waitFor();
  await button(page,'Rensa val').waitFor();
  await page.waitForTimeout(900);
  await snap(page,'calendar');
  console.log('QA example location', await page.getByText('Ditt exempel från startsidan').boundingBox());
  await settings(page);
  const body=page.locator('body');
  assert.match((await body.innerText()).replace(/\s+/g,' '),/Lugnets yta · 2 nätter · Sen utcheckning · Fikapaket|Lugnets yta · 2 nätter · Fikapaket · Sen utcheckning/);
  await overflow(page);
  for(let n=0;n<6;n++)await button(page,'Nästa månad').click();
  await button(page,/ 4 .*från /).first().click();
  await button(page,/Välj avresa/).click();
  await overflow(page);
  await button(page,'Fortsätt').click();
  await button(page,/Välj: .*Naturkärnan/).first().waitFor();
  await overflow(page);
  const mobile=page.viewportSize().width<600;
  await button(page,/Se alla bilder och läs mer/).first().click();
  const dialog=page.getByRole('dialog');
  await dialog.waitFor();
  const close=button(dialog,'Stäng');
  await close.waitFor();
  await dialog.locator('.sb-tent-scroll').evaluate(el=>el.scrollTop=el.scrollHeight);
  const rect=await close.boundingBox();
  console.log('QA gallery size',JSON.stringify(rect));
  assert.ok(rect && rect.height>=44 && rect.width>=44 && rect.y>=0 && rect.y+rect.height<=844);
  await close[mobile?'tap':'click']();
  await dialog.waitFor({state:'hidden'});
  console.log('QA gallery closed by',mobile?'tap':'mouse');
  console.log('QA dates, tent, price, two extras carried to demo');
  await button(page,'Fortsätt').click();
  await button(page,'Till betalning').waitFor();
  await overflow(page);
  await button(page,'Till betalning').click();
  await page.getByText('Dina uppgifter',{exact:true}).first().waitFor();
  await overflow(page);
  console.log('QA reached simulated payment, no submission');
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const width of [390,1440,320,768,1024]){ const test=sales, mobile=width<768; console.log('QA viewport',width);
      console.log('QA test',test.name,mobile?'mobile':'desktop');
      const page=await browser.newPage({locale:'sv-SE',timezoneId:'Europe/Stockholm',viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
      page.setDefaultTimeout(11000);
      await page.route('**/*',r=>r.request().url().startsWith(base+'/')&&r.request().method()==='GET'?r.continue():r.abort()); page.on('pageerror',e=>console.log('QA JS',e.message.slice(0,180)));
      try{await test(page);console.log('QA passed',test.name)}
      catch(err){
        console.error('QA failed',test.name,err.message.slice(0,600),err.stack.split('\n').filter(l=>l.includes('.cjs:')).slice(-3));
        console.log('QA current labels',(await page.locator('body').innerText({timeout:2000}).catch(()=>'')).slice(0,680));
        for(const f of page.frames().filter(f=>f.url().startsWith(base+'/boka/'))) console.log('QA guest labels',(await f.locator('body').innerText({timeout:2000}).catch(()=>'')).slice(-450));
        process.exitCode=1;
      }finally{await page.close()}
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});