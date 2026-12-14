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

 await page.goto(base,{waitUntil:"domcontentloaded"});
 await page.waitForTimeout(600);
 const consent=page.getByRole("button",{name:"Endast nödvändiga",exact:true});
 if(await consent.isVisible())await consent.click();
 await page.evaluate(()=>{
 window.scores=[];new MutationObserver(()=>{
 const score=document.body.innerText.match(/\d+ av 10 kontroller klara/);
 if(score && window.scores.at(-1)!==score[0])window.scores.push(score[0]);
 }).observe(document.body,{subtree:true,characterData:true,childList:true});
 history.pushState(null,"","/app/startklart");window.dispatchEvent(new PopStateEvent("popstate"));
 });
 const loading=page.getByText('Hämtar aktuella uppgifter…',{exact:true});
 for(const step of ['load','refresh']){
 if(step==='refresh')await page.getByRole('button',{name:"Uppdatera",exact:true}).click();
 await loading.waitFor();
 assert.equal(await page.getByText(/av 10 kontroller klara/).count(),0);
 await page.getByText("10 av 10 kontroller klara",{exact:true}).waitFor();
 await page.getByText(/Ingen betald direktbokning via Stripe ännu/).waitFor();
 const state=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,window.scores]);
 assert.deepEqual(state,[390,390,["10 av 10 kontroller klara"]]);
 console.log("QA passed",step,JSON.stringify(state));
 }
  }finally{await browser.close()}
})().catch(err=>{console.log(err.message);process.exitCode=1});