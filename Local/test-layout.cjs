'use strict'
const {chromium}=require('playwright-core')
const {MongoClient,ObjectId}=require('mongodb')
const {setup,uri}=require('./schema.cjs')
const fs=require('node:fs/promises'),path=require('node:path')
const {spawn,execFileSync}=require('node:child_process')
const {once}=require('node:events'),assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
process.chdir(__dirname)
const name='citizen_test_'+new ObjectId().toHexString()
const mongo=new MongoClient(uri,{serverSelectionTimeoutMS:5000}),db=mongo.db(name)
const env={...process.env,TEST_DB:name,PORT:'4198'}
const url='http://127.0.0.1:4198/'
const dir=path.join(__dirname,'private-files',name)
const passwords=[randomUUID(),randomUUID(),randomUUID()]
let browser,server
const errors=[],q=k=>db.collection(k)
async function login(page,route,email,password){
 await page.goto(url+'#'+route)
 await page.fill('[name=email]',email)
 await page.fill('[name=password]',password)
 await page.click('form .primary')
 await page.waitForSelector('.citizen .welcome')
}
async function run(){
 await setup(db)
 const categoryId=(await q('CATEGORIES').insertOne({name:'Roads',active:true})).insertedId
 const team=(await q('TEAMS').insertOne({name:'Street Services',active:true,memberIds:[]})).insertedId
 const staff=(file,data)=>execFileSync(process.execPath,[file],{env,input:JSON.stringify(data)})
 staff('create-admin.cjs',['منى عادل','admin@example.test',passwords[1]])
 staff('create-maintenance.cjs',['كريم حسن','worker@example.test',passwords[2],String(team)])
 server=spawn(process.execPath,['server.cjs'],{env,stdio:['ignore','pipe','inherit'],windowsHide:true})
 await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server exited before launch')}),delay(15000,null,{ref:false}).then(()=>{throw Error('Startup timeout')})])
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true})
 console.log('Browser',browser.version())
 const out=path.resolve(process.env.SCREEN_DIR||'ui-checks')
 await fs.mkdir(out,{recursive:true})
 const widths=[320,360,390,768,1024,1440]
 const issues=[],checked=[]
 async function inspect(p,view,ready){
   await p.waitForSelector(ready)
   await p.evaluate(()=>document.fonts.ready)
   for(const lang of ['ar','en']){
    if(await p.locator('html').getAttribute('lang')!==lang)await p.locator('header .tools button').first().click()
    await p.waitForSelector('html[lang='+lang+']')
    for(const width of widths){
     await p.setViewportSize({width,height:width<600?800:940})
     const result=await p.evaluate(()=>{
       const elements=Array.from(document.querySelectorAll('header,main,footer,main *,header *'))
       const bad=elements.filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.left< -1||r.right>innerWidth+1)&&!e.closest('.leaflet-container')})
       return {extra:document.documentElement.scrollWidth-innerWidth,bad:bad.slice(0,3).map(x=>x.tagName+'.'+x.className)}
     })
     checked.push({view,lang,width})
     if(result.extra>0||result.bad.length)issues.push([view,lang,width,result])
     if((width===390&&lang==='ar')||(width===320&&lang==='en'&&['dashboard','admin','new','inbox','review','repair','home'].includes(view))||(width===1440&&lang==='ar'&&['home','new','dashboard','admin','inbox','maintenance','review'].includes(view))){
       await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
       await p.screenshot({path:path.join(out,view+'-'+lang+width+'.png'),fullPage:width>760,animations:'disabled'})
     }
    }
   }
   await p.locator('header .tools button').first().click()
 }
 const guest=await browser.newPage()
 for(const view of ['home','login','register','admin','maintenance']){
   await guest.goto(url+'#'+view)
   await inspect(guest,view==='admin'||view==='maintenance'?view+'-signin':view,view==='home'?'.hero':view==='register'?'[name=confirm]':'.authBox')
 }
 await guest.setViewportSize({width:360,height:800})
 await guest.click('.mobile')
 await guest.waitForSelector('nav.visible')
 await guest.keyboard.press('Escape')
 await guest.waitForSelector('nav.visible',{state:'hidden'})
 await guest.close()
 const [cit,admin,worker]=await Promise.all([1,2,3].map(()=>browser.newPage()))
 for(const p of [cit,admin,worker]){p.setDefaultTimeout(4500);p.on('pageerror',e=>errors.push(e.message))}
 await login(admin,'admin','admin@example.test',passwords[1])
 await login(worker,'maintenance','worker@example.test',passwords[2])
 await cit.goto(url+'#register')
 for(const [key,value] of Object.entries({fullName:'أحمد محمود',email:'resident@example.test',password:passwords[0],confirm:passwords[0]}))await cit.fill('[name='+key+']',value)
 await cit.click('form .primary')
 await inspect(cit,'empty','.citizen .empty')
 await cit.setViewportSize({width:360,height:800})
 await cit.locator('.dock button').last().click()
 await inspect(cit,'profile','.profileForm')
 await cit.setViewportSize({width:360,height:800})
 await cit.locator('.dock button').nth(1).click()
 await cit.selectOption('.editor [name=categoryId]',String(categoryId))
 await inspect(cit,'new','.editor')
 await cit.setViewportSize({width:320,height:800})
 await cit.click('.editor .primary')
 await cit.waitForSelector('.fieldError')
 await cit.setInputFiles('[name=photos]','neighborhood.png')
 await cit.click('.photoBox button')
 assert.equal(await cit.locator('.previews img').count(),0)
 await cit.fill('[name=title]','حفرة أمام مدخل المدرسة')
 await cit.fill('[name=description]','عند معبر المشاة في شارع المدرسة')
 await cit.fill('[name=latitude]','30.044')
 await cit.fill('[name=longitude]','31.235')
 await cit.check('[name=isEmergency]')
 await cit.click('.editor .primary')
 await cit.waitForSelector('.event')
 const link=cit.url()
 await cit.goto(url+'#dashboard')
 await inspect(cit,'dashboard','a.panel')
 await admin.reload()
 await inspect(admin,'admin','.ticket')
 await admin.setViewportSize({width:360,height:800})
 await admin.click('.advToggle')
 await admin.waitForSelector('.extraFilters select')
 await admin.selectOption('.extraFilters select','Unassigned')
 await admin.click('.advToggle')
 await admin.locator('.dock button').nth(1).click()
 await inspect(admin,'directory','.record')
 for(let i=0;i<3;i++){
   await admin.locator('.stats button').nth(i).click()
   await admin.click('.toolsDir button')
   await inspect(admin,['user','team','category'][i],'.editor')
 }
 await admin.goto(link)
 await inspect(admin,'submitted','.decision .primary')
 await admin.click('.decision .primary')
 await inspect(admin,'review','.pickTeam')
 await admin.click('.choices button:last-child')
 await inspect(admin,'reject','[name=reason]')
 await admin.click('.choices button:first-child')
 await admin.selectOption('.pickTeam [name=teamId]',String(team))
 await admin.click('.decision .dark')
 await admin.waitForSelector('.event:nth-of-type(3)')
 await worker.reload()
 await inspect(worker,'maintenance','.ticket')
 await worker.click('.ticket')
 await inspect(worker,'start','.repair .primary')
 await worker.click('.repair .primary')
 await inspect(worker,'repair','.repair textarea')
 await worker.fill('.repair textarea','تم ردم الحفرة وإعادة رصف المعبر')
 await worker.click('.repair .primary')
 await inspect(worker,'resolved','.repair [role=status]')
 await cit.goto(link)
 await inspect(cit,'detail','.deadline')
 await cit.setViewportSize({width:360,height:800})
 await cit.locator('.dock button').nth(2).click()
 await inspect(cit,'inbox','button.panel')
 await cit.click('button.notice')
 await cit.waitForSelector('.deadline')
 await cit.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>window.testCopied=v}})})
 await cit.click('.refLine button')
 assert.equal(await cit.evaluate(()=>window.testCopied),await cit.innerText('.refLine bdi'))
 await cit.goto(url+'#account')
 await cit.fill('.profileForm [name=fullName]','LongName'.repeat(10))
 await cit.click('.profileForm button')
 await cit.waitForSelector('.profileForm [role=status]')
 await cit.goto(url+'#dashboard')
 await inspect(cit,'longname','.stats')
 console.log(JSON.stringify({count:checked.length,issues,errors}))
 await fs.writeFile(path.join(out,'results.json'),JSON.stringify({checked,issues,errors}))
 assert.deepEqual(issues,[]);assert.deepEqual(errors,[])


}
run().catch(e=>{console.error(e.message,e.stack?.split('\n').slice(-5),errors);process.exitCode=1}).finally(async()=>{
 await browser?.close()
 if(server&&server.exitCode===null&&server.signalCode===null){
   const exit=once(server,'exit');server.kill();await exit
 }
 if(/^citizen_test_[0-9a-f]{24}$/.test(name)&&dir===path.resolve(__dirname,'private-files',name)){
   await db.dropDatabase()
   await fs.rm(dir,{recursive:true,force:true})
   assert.equal((await mongo.db('admin').admin().listDatabases({nameOnly:true})).databases.some(d=>d.name===name),false)
   console.log('PASS temporary database and attachments removed')
 }
 await mongo.close()
})



