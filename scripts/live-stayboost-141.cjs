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
  const terms=page.getByRole('checkbox',{name:/Jag godkänner bokningsvillkoren i demon/});
  await terms.waitFor();
  await page.getByPlaceholder("Anna Lindqvist").fill("Test Exempel");
  await page.getByPlaceholder("anna@example.se").fill("demo@example.invalid");
  await page.getByPlaceholder("070 123 45 67").fill("070 123 45 67");
  const pay=button(page,/^Betala /).first();
  assert.ok(await pay.isDisabled());
  await page.getByPlaceholder("KANAL10",{exact:true}).fill('KANAL10');
  await button(page,"Aktivera").first().click();
  await page.getByText(/rabatt på boendet. Tillval har ordinarie pris/).first().waitFor();
  await terms.check();assert.ok(await pay.isEnabled());
  for(const name of ["tillval","boende","datum"])await button(page,"Tillbaka till "+name).click();
  await button(page,"Nästa månad").waitFor();
  await overflow(page);
  console.log("QA discount, conditions, 3 back actions, no submission");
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
  await page.goto(base+'/boka/anlaggning-c96440?view=stay',{waitUntil:'domcontentloaded'});
  console.log("QA guest language",await page.locator("html").getAttribute("lang"));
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
async function company(page){
 if(page.viewportSize().width===390){
 const edge=await page.request.post("https://dzicbkhtiafhsfizlxzw.supabase.co/functions/v1/guest-page",{data:{action:"arrival",token:""}});assert.equal(edge.status(),400);assert.equal((await edge.json()).error,"invalid_token");console.log("QA empty arrival rejected without guest data");
 }
 const r=await page.goto(base+"/app/login?mode=up",{waitUntil:'domcontentloaded'});
 assert.equal(r.status(),200);
 const headers=r.headers();
 console.log("QA app CSP",headers["content-security-policy"],headers["x-frame-options"]);
 await cookies(page);
 const org=page.locator('input[autocomplete=organization]');
 await org.waitFor();
 await overflow(page);
 const company="Stjärnorp skolan 1, 585 78 Vreta Kloster";
 assert.ok((await page.locator("body").innerText()).includes(company));
 if(page.viewportSize().width===390){
 for(const path of ["/","/villkor","/integritetspolicy","/cookies","/dpa"]){
  const res=await page.goto(base+path,{waitUntil:'domcontentloaded'});
  assert.equal(res.status(),200,path);
  await page.getByText(/Stjärnorp skolan 1/).first().waitFor({state:"attached"});
  assert.ok((await page.locator("body").innerText()).includes("559272-0220"),path);
  console.log("QA company",path);
 }
 }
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
  for(let n=0;n<18;n++){
    const response=await fetch(base+"/?qa=141-"+n,{headers:{"Cache-Control":"no-cache"}});
    if((await response.text()).includes("Stjärnorp skolan")){console.log('QA new footer served');break;}
    if(n===4||n===10)console.log("QA waiting for release")
    await new Promise(r=>setTimeout(r,5000));
  }
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const [test,mobile] of [[company,true],[sales,true],[showcase,true],[embedded,true],[company,false],[sales,false],[showcase,false],[embedded,false]]){
      console.log('QA test',test.name,mobile?'mobile':'desktop');
      const page=await browser.newPage({locale:test===showcase?'en-US':'sv-SE',timezoneId:'Europe/Stockholm',viewport:{width:mobile?390:1440,height:844},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
      page.setDefaultTimeout(18000);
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