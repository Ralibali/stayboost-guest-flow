const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const fs=require('fs');
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 const base="http://127.0.0.1:4187";
 const page=await browser.newPage({locale:"sv-SE",viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 page.setDefaultTimeout(7500);
 page.on("console",msg=>{if(msg.type()==="error"&&!msg.text().includes("Missing Supabase environment")) console.log("ADMIN console",msg.text().slice(0,320))});
 page.on("pageerror",err=>console.log("ADMIN js",err.message.slice(0,200)));
 await page.route('**/*',async r=>{
  const url=r.request().url();
  if(!url.startsWith(base+"/")||r.request().method()!=="GET")return r.abort();
  if(r.request().isNavigationRequest())return r.fulfill({contentType:"text/html",body:fs.readFileSync(".output/public/index.html","utf8")});
  return r.continue();
 });
 page.on("dialog",d=>d.accept());
 try{
 for(const path of ["installningar","startklart","bokningar","telefon","idag","kalender","intakter","prisregler","kallor",""]){
 try{
 await page.goto(base,{waitUntil:"domcontentloaded"});await page.waitForTimeout(600);await page.evaluate(path=>{history.pushState(null,"","/app/"+path);window.dispatchEvent(new PopStateEvent("popstate"));},path);
 await page.waitForTimeout(1400);
 const cookie=page.getByRole("button",{name:"Endast nödvändiga",exact:true});
 if(await cookie.isVisible())await cookie.click();
 const body=await page.locator("body").innerText();
 const [w,s]=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
 console.log("ADMIN",path,w,s,(await page.locator("h1").allInnerTexts()).slice(0,2),body.slice(-85));
 assert.ok(s<=w+1,"horizontal overflow");
 assert.ok(!body.includes("REDACT_ME_IN_THIS_VIEW"));
 assert.ok((await page.locator('h1').count())>0&&!body.includes("Något gick fel")&&!body.includes("Låt gästerna boka direkt hos dig"));
 if(path==="startklart"){assert.match(body,/2 bokningsposter överlappar/);assert.match(body,/av 10 kontroller/);}
 if(path==="installningar"){
 assert.equal(await page.locator('#kvitton').count(),1,"kvitton");
 assert.equal(await page.locator('#bokningsformular').count(),1,"booking form");
 await page.locator("#import summary").first().click();
 await page.getByText(/sirvoy-webhook.*•••/).first().waitFor();
 assert.ok(!(await page.locator("body").innerText()).includes("REDACT_ME_IN_THIS_VIEW"));
 }
 if(path==="bokningar"){
 await page.locator('summary').filter({hasText:"Granska importerade"}).click();
 const by=(name)=>page.getByRole('button',{name,exact:true});
 await by('Markera som dubblett').click();
 assert.ok(!(await page.locator("body").innerText()).includes("bokningsposter överlappar"));
 if(!await by("Ångra markering").isVisible())await page.locator('summary').filter({hasText:"Granska importerade"}).click();
 await by("Ångra markering").click();
 await page.getByText("2 bokningsposter överlappar.").first().waitFor();
 }
 if(path==="idag"||!path)assert.match(body,/17 juni 2027/);
 console.log("ADMIN pass",path||"overview");
 }catch(e){console.log("ADMIN fail",path,e.message.slice(0,235));process.exitCode=1}
 }
 }finally{await browser.close()}
})().catch(err=>{console.log(err.message);process.exitCode=1});