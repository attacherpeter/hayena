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
 const admin=await person('Administrator'), worker=await person('Maintenance Member')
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
 await svc.review(admin,r._id)
 await svc.assign(admin,r._id,team,'High')
 await svc.start(worker,r._id)
 await svc.resolve(worker,r._id,{note:'Done'})
 await call(u+'/rate',a,{rating:5})
 await call(u+'/rate',a,{rating:4},409)
 await call(u+'/reopen',a,{note:'Still broken'})
 const detail=await call(u,a)
 assert.equal(detail.history.length,6)
 assert.equal(detail.report.status,'In Progress')
 const alerts=await call('notifications',a)
 await call('notifications/'+alerts[0]._id+'/read',b,undefined,404,'PATCH')
 await call('notifications/'+alerts[0]._id+'/read',a,undefined,200,'PATCH')
 assert.equal((await call('notifications',a)).filter(n=>n.read).length,1)
 console.log('PASS upload, report ownership, timeline, rating, reopening and notification ownership')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 server?.kill()
 await db.dropDatabase();await c.close()
 const fs=require('node:fs/promises'),dir=require('node:path').resolve('private-files',name)
 if(/^citizen_test_[0-9a-f]{24}$/.test(name)&&dir===require('node:path').join(__dirname,'private-files',name))await fs.rm(dir,{recursive:true,force:true})
})



