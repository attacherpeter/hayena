'use strict'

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
const env={...process.env,TEST_DB:name,PORT:'4203'}
const url='http://127.0.0.1:4203/'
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
 browser=await require('puppeteer-core').launch({browser:'firefox',executablePath:process.env.FIREFOX_BIN||'C:/Program Files/Mozilla Firefox/firefox.exe',headless:true})
 console.log(await browser.version())
 async function screen(width,route){
   const p=await browser.newPage()
   p.setDefaultTimeout(8000)
   await p.setViewport({width,height:840})
   p.on('pageerror',e=>errors.push(e.message))
   await p.goto(url+'#'+route)
   await p.waitForSelector('form .primary')
   return p
 }
 async function check(p,sel){
  await p.waitForSelector(sel,{visible:true})
  await p.evaluate(()=>document.fonts.ready)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 async function signIn(width,route,email,pass){
   const p=await screen(width,route)
   await p.type('[name=email]',email)
   await p.type('[name=password]',pass)
   await p.click('form .primary')
   await check(p,'.welcome')
   return p
 }
 const citizen=await screen(360,'register')
 for(const [k,v] of Object.entries({fullName:'Test Resident',email:'resident@example.test',password:passwords[0],confirm:passwords[0]}))await citizen.type('[name='+k+']',v)
 await citizen.click('form .primary')
 await check(citizen,'.welcome')
 await citizen.click('.welcome .primary')
 await check(citizen,'.editor')
 await citizen.select('[name=categoryId]',String(categoryId))
 await citizen.type('[name=title]','Road repair')
 await citizen.type('[name=description]','At school')
 await citizen.type('[name=latitude]','30')
 await citizen.type('[name=longitude]','31')
 await citizen.click('.editor .primary')
 await check(citizen,'.event')
 const id=citizen.url().split('/').at(-1)
 const admin=await signIn(1280,'admin','admin@example.test',passwords[1])
 await admin.click('.ticket')
 await check(admin,'.decision .primary')
 await admin.click('.decision .primary')
 await check(admin,'.pickTeam')
 await admin.select('[name=teamId]',String(team))
 await admin.click('.decision .dark')
 await check(admin,'.event:nth-of-type(3)')
 const worker=await signIn(390,'maintenance','worker@example.test',passwords[2])
 await worker.click('.ticket')
 await check(worker,'.repair .primary')
 await worker.click('.repair .primary')
 await check(worker,'.repair textarea')
 await worker.type('.repair textarea','Repaired')
 await worker.click('.repair .primary')
 await check(worker,'.repair [role=status]')
 await citizen.reload()
 await check(citizen,'.deadline')
 await citizen.click('header .tools button')
 await check(citizen,'html[lang=en] .deadline')
 assert.equal((await q('REPORTS').findOne({_id:new ObjectId(id)})).status,'Resolved')
 assert.deepEqual(errors,[])
 console.log('PASS Firefox resident 360, admin 1280, maintenance 390, English/Arabic, report and repair')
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




