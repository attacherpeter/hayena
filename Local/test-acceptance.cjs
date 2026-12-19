const {MongoClient,ObjectId}=require('mongodb'),{uri,setup}=require('./schema.cjs')
const {spawn}=require('node:child_process'),assert=require('node:assert/strict')
const {reportsService}=require('./transactions.cjs')
const {setTimeout:delay}=require('node:timers/promises')
const name='citizen_test_'+new ObjectId().toHexString(),c=new MongoClient(uri),db=c.db(name)
const base='http://127.0.0.1:4192/api/'
let server
async function call(url,token,body,status=200,method=body?'POST':'GET'){
 const form=body instanceof FormData
 const res=await fetch(base+url,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(form?{}:{'Content-Type':'application/json'})},body:form?body:JSON.stringify(body)})
 const data=await res.json()
 assert.equal(res.status,status,url+' '+data.message)
 return data.data
}
async function test(){
 await setup(db)
 server=spawn(process.execPath,['server.cjs'],{stdio:['ignore','pipe','inherit'],windowsHide:true,env:{...process.env,TEST_DB:name,PORT:'4192'}})
 const svc=reportsService(c,name)
 const categoryId=(await db.collection('CATEGORIES').insertOne({name:'Roads',active:true})).insertedId
 async function person(role){
 return (await db.collection('USERS').insertOne({fullName:'Sample',email:role.split(' ')[0].toLowerCase()+'@example.test',role,active:true,passwordHash:'disabled'})).insertedId}
 const password=require('crypto').randomUUID()
 const credentials={email:'administrator@example.test',password}
 require('node:child_process').execFileSync(process.execPath,['create-admin.cjs'],{env:{...process.env,TEST_DB:name},input:JSON.stringify(['أحمد سامي',credentials.email,password])})
 const admin=(await db.collection('USERS').findOne({email:credentials.email,role:'Administrator'}))._id
 const worker=await person('Maintenance Member')
 const team=(await db.collection('TEAMS').insertOne({name:'Streets',memberIds:[worker],active:true})).insertedId
 await Promise.race([require('node:events').once(server.stdout,'data'),delay(12000,null,{ref:false}).then(()=>{throw Error('Server timeout')})])
 async function register(n){
 const user={fullName:'Tester '+n,email:n+'@example.test',password:require('crypto').randomUUID()}
 await call('auth/register',null,user,201)
 return (await call('auth/login',null,user)).token
 }
 const a=await register('first'),b=await register('second')
 await call('reports/mine',null,undefined,401)
 const form=new FormData()
 for(const [k,v] of Object.entries({title:'Road damage',description:'Near square',categoryId,longitude:31,latitude:30,isEmergency:true}))form.set(k,v)
 form.set('photos',new Blob([require('fs').readFileSync('neighborhood.png')],{type:'image/png'}),'example.png')
 const {report:r}=await call('reports',a,form,201)
 const u='reports/'+r._id
 assert.equal((await call('reports/mine',a)).length,1)
 assert.equal((await call('reports/mine',b)).length,0)
 await call(u,b,undefined,404)
 const photo=base+u+'/photo/'+r.photos[0]
 for(const [t,n] of [[a,200],[b,404]])assert.equal((await fetch(photo,{headers:{Authorization:'Bearer '+t}})).status,n)
 assert.equal(await db.collection('NOTIFICATIONS').countDocuments({userId:admin,reportId:new ObjectId(r._id)}),1)

 const manager=(await call('auth/login',null,credentials)).token
 await call('reports',a,undefined,403)
 await call('teams',a,undefined,403)
 for(const action of ['review','assign','reject'])await call(u+'/'+action,a,{},403)
 await call('reports/mine',manager,undefined,403)
 assert.equal((await call('reports',manager)).total,1)
 assert.equal((await call('teams',manager))[0]._id,String(team))
 assert.equal((await call(u,manager)).author.fullName,'Tester first')
 assert.equal((await fetch(photo,{headers:{Authorization:'Bearer '+manager}})).status,200)
 const payload={teamId:String(team),priority:'High'}
 await call(u+'/assign',manager,payload,409)
 await call(u+'/review',manager,{})
 await call(u+'/review',manager,{},409)
 await call(u+'/reject',manager,{reason:'  '},400)
 await call(u+'/assign',manager,{...payload,priority:'invalid'},400)
 await call(u+'/assign',manager,{...payload,teamId:String(new ObjectId())},409)
 await call(u+'/assign',manager,payload)
 assert.equal((await call(u,a)).report.priority,'High')
 assert.equal(await db.collection('NOTIFICATIONS').countDocuments({userId:worker}),1)
 const rejectReport=(await call('reports',b,{categoryId:String(categoryId),title:'Road',description:'Another issue',longitude:31,latitude:30},201)).reportId
 const url='reports/'+rejectReport
 await call(url+'/review',manager,{})
 await call(url+'/reject',manager,{reason:'Duplicate'})
 const rejected=await call(url,b)
 assert.equal(rejected.report.status,'Rejected')
 assert.equal(rejected.history.at(-1).note,'Duplicate')
 assert.equal((await call('notifications',b)).length,2)
 console.log('PASS role isolation, review, assignment, rejection, conflict handling and alerts')

 const secondTeam=(await db.collection('TEAMS').insertOne({name:'Water',memberIds:[],active:true})).insertedId
 async function provision(email,tid){
   require('node:child_process').execFileSync(process.execPath,['create-maintenance.cjs'],{env:{...process.env,TEST_DB:name},input:JSON.stringify(['كريم عادل',email,password,String(tid)])})
   return (await call('auth/login',null,{email,password})).token
 }
 const workerEmail='tech@example.test'
 const tech=await provision(workerEmail,team),other=await provision('water@example.test',secondTeam)
 const tasks='reports/team-tasks'
 for(const t of [a,manager])await call(tasks,t,undefined,403)
 await call('reports',tech,undefined,403)
 await call(u+'/assign',tech,payload,403)
 await call(u+'/rate',tech,{rating:5},403)
 await call(u+'/start',manager,{},403)
 await call(u+'/resolve',a,{note:'done'},403)
 assert.equal((await call(tasks,other)).length,0)
 assert.equal((await call(tasks,tech))[0]._id,r._id)
 assert.equal((await call(tasks+'?history=true',tech)).items.length,1)
 await call(u,other,undefined,404)
 await call(u+'/start',other,{},404)
 await call(u+'/resolve',other,{note:'Done'},404)
 assert.equal((await fetch(photo,{headers:{Authorization:'Bearer '+other}})).status,404)
 await call(u+'/resolve',tech,{note:'Too early'},409)
 await call(u+'/start',tech,{})
 await call(u+'/start',tech,{},409)
 await call(u+'/resolve',tech,{note:' '},400)
 const invalid=new FormData()
 invalid.set('proofPhotos',new Blob(['invalid']),'bad.jpg')
 await call(u+'/resolve',tech,invalid,400)
 const proof=new FormData()
 proof.set('proofPhotos',form.get('photos'),'done.png')
 await call(u+'/resolve',tech,proof)
 const resolved=await call(u,a)
 const file=resolved.history.at(-1).proofPhotos[0]
 assert.equal(resolved.report.status,'Resolved')
 assert.equal((await call(tasks,tech)).length,0)
 assert.equal((await call(tasks+'?history=true',tech)).items[0].status,'Resolved')
 for(const [t,n] of [[a,200],[manager,200],[tech,200],[other,404],[b,404]]){
   const result=await fetch(base+u+'/photo/'+file,{headers:{Authorization:'Bearer '+t}})
   assert.equal(result.status,n);await result.body.cancel()
 }
 console.log('PASS team authorization, state transitions, image evidence, history and photo privacy')

 await call(u+'/rate',a,{rating:5})
 await call(u+'/rate',a,{rating:4},409)
 await call(u+'/reopen',a,{note:'Still broken'})
 assert.equal((await call(tasks,tech))[0].last.oldStatus,'Resolved')
 const detail=await call(u,a)
 assert.equal(detail.history.length,6)
 assert.equal(detail.report.status,'In Progress')
 const alerts=await call('notifications',a)
 await call('notifications/'+alerts[0]._id+'/read',b,undefined,404,'PATCH')
 await call('notifications/'+alerts[0]._id+'/read',a,undefined,200,'PATCH')
 assert.equal((await call('notifications',a)).filter(n=>n.read).length,1)
 await call(u+'/resolve',tech,{note:'Fixed again'})
 const patch=(route,body,status=200,t=manager)=>call(route,t,body,status,'PATCH')
 await call('directory',a,undefined,403)
 await call('directory',tech,undefined,403)
 await call('dashboard/export',a,undefined,403)
 await patch('users/me',{fullName:'First Name',role:'Administrator'},400,a)
 const profile=await patch('users/me',{fullName:'First Name',phone:'01012345678'},200,a)
 assert.equal(profile.role,'Citizen')
 assert.equal(profile.phone,'01012345678')
 assert(!profile.passwordHash)
 await patch('users/me',{fullName:'First Name',phone:''},200,a)
 const staff=await call('users',manager,{fullName:'New Worker',email:'worker3@example.test',role:'Citizen',password,active:true},201)
 const oldToken=(await call('auth/login',null,{email:staff.email,password})).token
 await patch('users/'+staff._id,{role:'Maintenance Member'})
 await call('auth/me',oldToken,undefined,401)
 await patch('users/'+admin,{active:false},409)
 const addTeam=await call('teams',manager,{name:'New team',active:true,memberIds:[staff._id]},201)
 await patch('teams/'+addTeam._id,{memberIds:[String(admin)]},400)
 await patch('teams/'+addTeam._id,{name:'New name',memberIds:[],active:false})
 await patch('users/'+staff._id,{active:false})
 await patch('teams/'+team,{active:false},409)
 const addCat=await call('categories',manager,{name:'Gardens',active:true},201)
 await patch('categories/'+addCat._id,{name:'Parks',active:false})
 assert(!(await call('categories',b)).some(x=>x._id===addCat._id))
 const directory=await call('directory',manager)
 assert(directory.users.every(x=>!x.passwordHash))
 assert.equal(directory.teams.find(x=>x._id===addTeam._id).memberIds.length,0)
 console.log('PASS profile, roles, directory, deactivation and membership')
 const csv=async filters=>{
   const response=await fetch(base+'dashboard/export?'+new URLSearchParams(filters),{headers:{Authorization:'Bearer '+manager}})
   assert.equal(response.status,200)
   return (await response.text()).trim().split('\r\n')
 }
 const exported=await csv({cat:String(categoryId),state:'Resolved',priority:'High',from:new Date(Date.now()-86400000).toISOString()})
 assert.equal(exported.length,2)
 assert(exported[1].includes(r.reportNumber)&&!exported.join('').includes('@'))
 assert.equal((await csv({priority:'Unassigned'})).length,2)
 assert.equal((await csv({cat:addCat._id})).length,1)
 assert.equal((await csv({until:'2000-01-01T00:00:00.000Z'})).length,1)
 console.log('PASS CSV category, status, priority, unassigned, dates and privacy')
 const email='audit@example.test'
 const account={fullName:'Test Audit',email,password}
 const {user}=await call('auth/register',null,account,201)
 await call('auth/register',null,account,409)
 await call('auth/login',null,{email,password:'incorrect'},401)
 const auth=(await call('auth/login',null,account)).token
 await db.collection('USERS').updateOne({_id:new ObjectId(user.id)},{$set:{active:false}})
 await call('auth/login',null,account,401)
 await call('reports/mine',auth,undefined,401)
 console.log('PASS identity, retry, inactive session')
 const draft={title:'Audit case',description:'Test',categoryId:String(categoryId),isEmergency:true}
 const total=await db.collection('REPORTS').countDocuments()
 await call('reports',a,draft,400)
 await call('reports',a,{...draft,longitude:181,latitude:30},400)
 assert.equal(await db.collection('REPORTS').countDocuments(),total)
 const receipt=await call('reports',a,{...draft,longitude:31,latitude:30},201)
 const path='reports/'+receipt.reportId
 assert.equal((await call(path,a)).history.length,1)
 assert((await call('notifications',manager)).some(x=>x.reportId===receipt.reportId&&x.message.includes('URGENT')))
 console.log('PASS location retry, one initial entry, urgent notification')
 await call(path+'/review',manager,{})
 await db.collection('TEAMS').updateOne({_id:secondTeam},{$set:{active:false}})
 await call(path+'/assign',manager,{...payload,teamId:String(secondTeam)},409)
 const secondEmail='admin2@example.test'
 require('node:child_process').execFileSync(process.execPath,['create-admin.cjs'],{env:{...process.env,TEST_DB:name},input:JSON.stringify(['Test Admin',secondEmail,password])})
 const adminTwo=(await call('auth/login',null,{email:secondEmail,password})).token
 const statuses=await Promise.all([manager,adminTwo].map(async t=>(await fetch(base+path+'/assign',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify(payload)})).status))
 assert.deepEqual(statuses.sort(),[200,409])
 assert.equal((await call(path,a)).history.filter(x=>x.newStatus==='Assigned').length,1)
 console.log('PASS inactive team, concurrent assignment',statuses)
 await call(path+'/start',tech,{})
 await call(path+'/resolve',tech,{},400)
 await call(path+'/resolve',tech,{note:'Repaired'},200)
 await call(path+'/rate',a,{rating:6},400)
 await call(path+'/rate',a,{rating:4})
 await call(path+'/rate',a,{rating:3},409)
 const first=await call(path,a)
 assert.equal(first.history.at(-1).rating,4)
 const owner=first.report.citizenId
 const original=Date.now
 async function at(hours,work){
   Date.now=()=>Date.parse(first.history.at(-1).changedAt)+hours*3600000
   try{return await work()}finally{Date.now=original}
 }
 await at(168,()=>assert.rejects(svc.reopen(owner,receipt.reportId,'Issue persists'),{code:'WINDOW_EXPIRED'}))
 console.log('PASS reopen denied at exactly 168 hours')
 await at(167,()=>svc.reopen(owner,receipt.reportId,'Issue persists'))
 await at(167.5,()=>svc.resolve(worker,receipt.reportId,{note:'Repaired again'}))
 const again=await call(path,a)
 assert.equal(again.report.teamId._id,String(team))
 assert.equal(again.history.at(-3).rating,4)
 await at(168,()=>assert.rejects(svc.closeExpired(receipt.reportId),{code:'TOO_EARLY'}))
 await at(335.5,()=>svc.closeExpired(receipt.reportId))
 const final=await call(path,a)
 assert.equal(final.report.status,'Closed')
 const lastRecord=await db.collection('STATUS_HISTORY').findOne({reportId:new ObjectId(receipt.reportId),newStatus:'Closed'})
 assert.equal(lastRecord.changedBy,null)
 console.log('PASS ratings, 167h reopen, renewed deadline, explicit system close')

 const hist=db.collection('STATUS_HISTORY'),rid=new ObjectId(r._id)
 const oldEvents=await hist.find({reportId:rid}).sort({changedAt:1,_id:1}).toArray()
 const deadline=Date.now()+3000
 for(const [idx,ev] of oldEvents.entries())await hist.updateOne({_id:ev._id},{$set:{changedAt:new Date(deadline-168*3600000-(oldEvents.length-1-idx)*1000)}})
 const exit=require('node:events').once(server,'exit');server.kill();await exit
 server=spawn(process.execPath,['server.cjs'],{stdio:['ignore','pipe','inherit'],windowsHide:true,env:{...process.env,TEST_DB:name,PORT:'4192'}})
 await Promise.race([require('node:events').once(server.stdout,'data'),delay(12000,null,{ref:false}).then(()=>{throw Error('Restart timeout')})])
 await delay(Math.max(0,deadline-Date.now())+900)
 assert.equal((await db.collection('REPORTS').findOne({_id:rid})).status,'Closed')
 assert.equal(await hist.countDocuments({reportId:rid,newStatus:'Closed',changedBy:null}),1)
 assert.equal(await db.collection('NOTIFICATIONS').countDocuments({reportId:rid,message:/ - Closed - /}),1)
 console.log('PASS scheduled closure at expiry and one notification')

 console.log('PASS upload, report ownership, timeline, rating, reopening and notification ownership')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 server?.kill()
 await db.dropDatabase();await c.close()
 const fs=require('node:fs/promises'),dir=require('node:path').resolve('private-files',name)
 if(/^citizen_test_[0-9a-f]{24}$/.test(name)&&dir===require('node:path').join(__dirname,'private-files',name))await fs.rm(dir,{recursive:true,force:true})
})






