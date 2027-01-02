import {chromium} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
const [html,dir]=process.argv.slice(2);
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
let errors=[];
page.on("pageerror",e=>{errors.push(e.message);console.log("error",e.message)});
page.on("console",e=>{if(e.type()==="error"){errors.push(e.text().slice(0,2000));console.log("console",e.text().slice(0,2000))}});
await page.goto(pathToFileURL(html).href,{waitUntil:"load"});
await page.waitForFunction(()=>window.__kit&&window.VargaActor&&window.VargaBat,{timeout:40000});
let takeTimes={rite:[.18,.68,1.08,1.38,1.54,1.77,2.1],orb:[.22,.45,.62,.85],vein:[.2,.43,1.1,1.27,3.15],possess:[.2,.46,.64,.85,1.23],ex:[.2,.46,.95,2.17],pact:[.16,.60,.82,1.03],wound:[.25,.48,.68,.86],bat:[.3,.66,.9,1.7,2.8,3.32]};
for(const [take,times] of Object.entries(takeTimes)){
 await page.evaluate(take=>{__kit.ui.cam="game";__kit.ui.speed=0;__kit.start("varga-a."+take)},take);
 for(const t of times){await page.evaluate(t=>__kit.setClock(t),t);await page.waitForTimeout(100);await page.locator("#c").screenshot({path:path.join(dir,take+"-"+t+".png")})}
 console.log(take,await page.evaluate(()=>({calls:__kit.info().render.calls,tri:__kit.info().render.triangles})));
}
// Check animated noise changes with real time, rather than only fixed frames.
await page.evaluate(()=>{__kit.ui.cam="game";__kit.ui.speed=1;__kit.start("varga-a.vein");__kit.setClock(1)});
await page.waitForTimeout(350);
await page.locator("#c").screenshot({path:path.join(dir,"vein-motion-a.png")});
await page.waitForTimeout(400);
await page.locator("#c").screenshot({path:path.join(dir,"vein-motion-b.png")});
await page.evaluate(()=>{__kit.ui.cam="actor";__kit.ui.speed=0;document.querySelector("#noVfx").checked=true;__kit.start("varga-a.rite");__kit.setClock(.22)});
await page.waitForTimeout(150);
await page.locator("#c").screenshot({path:path.join(dir,"animation-only.png")});
writeFileSync(path.join(dir,"report.json"),JSON.stringify({takes:Object.keys(takeTimes).length,frames:Object.values(takeTimes).flat().length,errors},null,2));
await browser.close();
if(errors.length)process.exit(1);
