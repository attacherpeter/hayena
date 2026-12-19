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
let browser,server,number,reportId
const errors=[],log=[],screens=[]
const users={},roles=['Citizen','Administrator','Maintenance Member']
const q=k=>db.collection(k)
async function verify(state,actor,recipients){
 const row=await q('REPORTS').findOne({_id:reportId})
 assert.equal(row.reportNumber,number)
 assert.equal(row.status,state)
 assert(row.citizenId.equals(users[0]))
 const history=await q('STATUS_HISTORY').find({reportId}).sort({changedAt:1,_id:1}).toArray()
 assert.equal(history.length,log.length+1)
 const last=history.at(-1)
 assert.equal(last.oldStatus,log.at(-1)?.state??null)
 assert.equal(last.newStatus,state)
 assert(last.changedBy.equals(users[actor]))
 if(history.length>1)assert(last.changedAt>history.at(-2).changedAt)
 const alerts=await q('NOTIFICATIONS').find({reportId,createdAt:last.changedAt}).toArray()
 assert.deepEqual(alerts.map(x=>String(x.userId)).sort(),recipients.map(i=>String(users[i])).sort())
 assert(alerts.every(x=>x.message.includes(number)&&x.message.includes(state)&&!x.read))
 log.push({state,actor,recipients,at:last.changedAt.toISOString()})
 console.log('PASS',state,roles[actor],alerts.length,'alerts')
 return {row,last,history}
}
async function capture(page,label,selector='main'){
 await page.evaluate(()=>document.fonts.ready)
 await page.waitForTimeout(250)
 const shot=await page.locator(selector).screenshot({type:'jpeg',quality:83})
 screens.push({label,src:'data:image/jpeg;base64,'+shot.toString('base64')})
}
async function login(page,route,email,password){
 await page.goto(url+'#'+route)
 await page.fill('[name=email]',email)
 await page.fill('[name=password]',password)
 await page.click('form .primary')
 await page.waitForSelector('.citizen .welcome')
}
async function fixture(page,after){
 await page.setContent('<html dir="rtl"><style>body{margin:0;color:white;font:700 25px Tahoma}div{width:360px;height:200px;display:grid;place-content:center;text-align:center;gap:16px;background:'+(after?'#13574f':'#a83916')+'}small{font-size:15px;font-weight:400}</style><div>'+(after?'بعد الإصلاح':'قبل الإصلاح')+'<small>صورة اختبار · بلاغ طريق</small></div></html>')
 const buffer=await page.locator('div').screenshot()
 return {name:after?'after.png':'before.png',mimeType:'image/png',buffer}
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
 browser=await chromium.launch({channel:'chrome',headless:true})
 const pages=await Promise.all([390,1240,390].map(async width=>{
   const p=await browser.newPage({viewport:{width,height:870},locale:'ar-EG',timezoneId:'Africa/Cairo'})
   p.setDefaultTimeout(7000)
   p.on('pageerror',e=>errors.push(e.message))
   p.on('response',r=>{if(r.url().startsWith(url+'api/')&&r.status()>=400)errors.push([r.status(),r.url()])})
   return p
 }))
 const [cit,admin,worker]=pages
 const scratch=await browser.newPage(),before=await fixture(scratch,false),after=await fixture(scratch,true)
 await scratch.close()
 await login(admin,'admin','admin@example.test',passwords[1])
 await login(worker,'maintenance','worker@example.test',passwords[2])
 await cit.goto(url+'#new/4')
 await cit.click('.swap a')
 for(const [key,value] of Object.entries({fullName:'أحمد محمود',email:'resident@example.test',password:passwords[0],confirm:passwords[0]}))await cit.fill('[name='+key+']',value)
 await cit.click('form .primary')
 await cit.waitForSelector('.editor')
 for(const [i,role] of roles.entries()){
   const user=await q('USERS').findOne({role})
   users[i]=user._id
   assert(user.active&&user.passwordHash&&!user.password)
 }
 assert((await q('TEAMS').findOne({_id:team})).memberIds[0].equals(users[2]))
 assert.equal(await cit.inputValue('[name=categoryId]'),String(categoryId))
 const title='حفرة أمام مدخل المدرسة'
 await cit.fill('[name=title]',title)
 await cit.fill('[name=description]','عند معبر المشاة في شارع المدرسة')
 await cit.fill('[name=latitude]','30.044')
 await cit.fill('[name=longitude]','31.235')
 await cit.check('[name=isEmergency]')
 await cit.setInputFiles('[name=photos]',before)
 await cit.click('.editor .primary')
 await cit.waitForSelector('.event')
 await cit.waitForSelector('.previews img')
 reportId=new ObjectId(cit.url().split('/').at(-1))
 number=(await q('REPORTS').findOne({_id:reportId})).reportNumber
 assert((await cit.innerText('main')).includes(number))
 const first=await verify('Submitted',0,[1])
 assert(first.row.categoryId.equals(categoryId)&&first.row.isEmergency)
 assert.deepEqual(first.row.location.coordinates,[31.235,30.044])
 assert.deepEqual(await fs.readFile(path.join(dir,first.row.photos[0])),before.buffer)
 await capture(cit,'تقديم البلاغ من الموبايل')
 await admin.reload()
 await admin.waitForSelector('.ticket em')
 assert.equal(await admin.locator('.ticket').count(),1)
 await admin.click('.ticket')
 await admin.waitForSelector('.previews img')
 await admin.click('.decision .primary')
 await admin.waitForSelector('.pickTeam')
 await verify('Under Review',1,[0])
 await admin.selectOption('.pickTeam [name=teamId]',String(team))
 assert.equal(await admin.inputValue('.pickTeam [name=priority]'),'Urgent')
 await capture(admin,'اختيار الفريق والأولوية','.decision')
 await admin.click('.decision .dark')
 await admin.waitForSelector('.event:nth-of-type(3)')
 const assigned=await verify('Assigned',1,[0,2])
 assert(assigned.row.teamId.equals(team)&&assigned.row.priority==='Urgent')
 await worker.reload()
 await worker.waitForSelector('.ticket')
 await worker.click('.workspaceBar a[href="#notifications"]')
 await worker.click('button.panel')
 await worker.waitForSelector('.repair .primary')
 assert.equal(await q('NOTIFICATIONS').countDocuments({userId:users[2],read:true}),1)
 await worker.click('.repair .primary')
 await worker.waitForSelector('.repair textarea')
 await verify('In Progress',2,[0])
 assert(await worker.isDisabled('.repair .primary'))
 const note='تم ردم الحفرة وإعادة رصف المعبر'
 await worker.fill('.repair textarea',note)
 await worker.setInputFiles('[name=proofPhotos]',after)
 await worker.waitForSelector('.repair .previews img')
 await capture(worker,'توثيق الإصلاح من الموبايل','.repair')
 await worker.click('.repair .primary')
 await worker.waitForSelector('.repair [role=status]')
 const fixed=await verify('Resolved',2,[0])
 assert.equal(fixed.last.note,note)
 assert.notEqual(fixed.last.proofPhotos[0],first.row.photos[0])
 assert.deepEqual(await fs.readFile(path.join(dir,fixed.last.proofPhotos[0])),after.buffer)
 await cit.reload()
 await cit.waitForSelector('.event .previews img')
 await cit.waitForSelector('.deadline')
 assert((await cit.innerText('.event:last-child')).includes(note))
 await cit.selectOption('.panel select','4')
 await cit.click('.panel .dark')
 await cit.waitForSelector('.event p')
 assert.equal((await q('STATUS_HISTORY').findOne({_id:fixed.last._id})).rating,4)
 assert.equal(await q('STATUS_HISTORY').countDocuments({reportId}),5)
 await capture(cit,'الإثبات والتقييم عند المواطن','.panel:has(.event)')
 await cit.click('summary')
 const reason='هبوط جديد عند طرف المعبر'
 await cit.fill('details textarea',reason)
 await cit.click('details button')
 await cit.waitForSelector('.event:nth-of-type(6)')
 const back=await verify('In Progress',0,[0,2])
 assert(back.row.teamId.equals(team))
 assert.equal(back.last.note,reason)
 assert.equal(back.history[4].rating,4)
 assert.deepEqual(back.history[4].proofPhotos,fixed.last.proofPhotos)
 await worker.goto(url+'#maintenance')
 await worker.waitForSelector('.ticket')
 await worker.click('.urgentToggle')
 await worker.click('.ticket')
 await worker.waitForSelector('.returnNote')
 assert((await worker.innerText('.returnNote')).includes(reason))
 await capture(worker,'رجوع البلاغ للفريق نفسه','.repair')
 await admin.reload()
 await admin.waitForSelector('.event:nth-of-type(6)')
 assert((await admin.innerText('main')).includes(reason))
 assert.equal(await admin.locator('.event').count(),6)
 for(const [index,expected] of [5,1,2].entries())assert.equal(await q('NOTIFICATIONS').countDocuments({reportId,userId:users[index]}),expected)
 assert.equal(await q('REPORTS').countDocuments({}),1)
 assert.equal(await q('NOTIFICATIONS').countDocuments({reportId}),8)
 assert.deepEqual(errors,[])
 console.log('PASS one report, 6 transitions, 8 notifications, both photos, 4/5 and reopen',number)
 const recovery=require('./recovery.cjs')
 const archive=await recovery.backup(mongo,name,dir)
 const recovered=await recovery.restore(mongo,archive)
 assert(/^hayena_restore_[0-9a-f]{24}$/.test(recovered))
 const service=spawn(process.execPath,['server.cjs'],{env:{...process.env,TEST_DB:'',HAYENA_RESTORE_DB:recovered,PORT:'4205'},stdio:['ignore','pipe','inherit'],windowsHide:true})
 try{
  await Promise.race([once(service.stdout,'data'),delay(12000,null,{ref:false}).then(()=>{throw Error('Recovery startup timed out')})])
  const restoredRoot='http://127.0.0.1:4205/api/'
  const loginRes=await fetch(restoredRoot+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'resident@example.test',password:passwords[0]})})
  assert.equal(loginRes.status,200)
  const headers={Authorization:'Bearer '+(await loginRes.json()).data.token}
  const resource=restoredRoot+'reports/'+reportId
  const result=(await (await fetch(resource,{headers})).json()).data
  assert.equal(result.report.reportNumber,number)
  assert.equal(result.history.length,6)
  assert.equal(result.history[4].rating,4)
  for(const [file,expected] of [[result.report.photos[0],before.buffer],[result.history[4].proofPhotos[0],after.buffer]]){
    const response=await fetch(resource+'/photo/'+file,{headers})
    assert.equal(response.status,200)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),expected)
  }
  console.log('PASS restored server login, report, rating, history and authenticated photo downloads')
 }finally{
   if(service.exitCode===null&&service.signalCode===null){const exited=once(service,'exit');service.kill();await exited}
   await mongo.db(recovered).dropDatabase()
   const dest=path.resolve(__dirname,'private-files',recovered)
   if(path.dirname(dest)===path.resolve(__dirname,'private-files')&&path.basename(dest)===recovered)await fs.rm(dest,{recursive:true,force:true})
 }

 await fs.writeFile(path.join(archive,fixed.last.proofPhotos[0]),'damaged copy')
 await assert.rejects(recovery.restore(mongo,archive,true),/checksum mismatch/)
 console.log('PASS damaged backup rejected')
 await report()
}

async function report(){
 const p=await browser.newPage()
 const ar=['المواطن','الأدمن','فريق الصيانة']
 const card=i=>'<figure><figcaption>'+screens[i].label+'</figcaption><img src="'+screens[i].src+'"></figure>'
 const head='<header>حيّنا  /  اختبار الأدوار الثلاثة <span dir="ltr">'+number+'</span></header>'
 const table=log.map((r,i)=>'<tr><td>'+(i+1)+'</td><td dir="ltr">'+r.state+'</td><td>'+ar[r.actor]+'</td><td>'+r.recipients.map(n=>ar[n]).join('، ')+'</td></tr>').join('')
 await p.setContent(`<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>
 @page{size:A4;margin:12mm 14mm}body{font:14px/1.55 Tahoma,Arial;margin:0;color:#123b38}
 header{display:flex;justify-content:space-between;border-bottom:2px solid;padding-bottom:8px;font-weight:bold}
 header span{font:12px monospace}h1{margin:16px 0 5px;font-size:25px}p{margin:6px 0 14px}
 section+section{break-before:page}table{border-collapse:collapse;width:100%}th,td{padding:7px 10px;border-bottom:1px solid #ddd;text-align:right}th{background:#123b38;color:white}
 .pair{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:start}figure{margin:12px 0;text-align:center}figcaption{font-weight:bold;margin-bottom:7px}img{width:100%;object-fit:contain;max-height:410px}section:first-child img{max-height:430px}section+section .pair img{max-height:370px}h3{margin:8px 0}
 .wide img{max-height:320px}aside{padding:10px 14px;background:#fbf7ef;border-right:3px solid #cf401c;margin:12px 0}footer{font-size:12px}
 </style><section>${head}<h1>بلاغ واحد من التقديم لإعادة الفتح</h1>
 <p>نجحت التجربة في ثلاث جلسات Chrome منفصلة على قاعدة MongoDB مؤقتة. استخدم المواطن وفريق الصيانة عرض ٣٩٠ بكسل، واستخدم المسؤول عرض ١٢٤٠ بكسل.</p>
 <table><tr><th>الخطوة</th><th>الحالة المسجلة</th><th>من نفّذها</th><th>مستلمو الإشعارات</th></tr>${table}</table>
 <aside>تطابق رقم البلاغ في الخطوات الست. سجلت القاعدة ٨ إشعارات. أُضيف التقييم إلى سجل الإصلاح من دون إضافة حالة جديدة.</aside>
 <div class="pair">${card(0)}${card(2)}</div>
 <footer>الصور المرفوعة عينات اختبار. قورنت بيانات الملفين بالأصل قبل حذف قاعدة الاختبار. تاريخ التشغيل ${new Date().toLocaleDateString('ar-EG')}.</footer></section>
 <section>${head}<h1>الإسناد والتقييم وإعادة الفتح</h1>
 <div class="wide">${card(1)}</div>
 <div class="pair">${card(3)}${card(4)}</div>
 <aside>بعد إعادة الفتح ظل التقييم ٤ من ٥ محفوظًا مع دليل الإصلاح. ظهرت ملاحظة المواطن للفريق نفسه وللإدارة.</aside>
 <footer>توزيع الإشعارات المحفوظة · ٥ للمواطن، وإشعار واحد للإدارة، وإشعاران لفريق الصيانة.</footer></section></html>`)
 await p.pdf({path:'Hayena-E2E.pdf',preferCSSPageSize:true,printBackground:true})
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


