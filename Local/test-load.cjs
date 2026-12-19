'use strict'
const {MongoClient,ObjectId}=require('mongodb'),{setup,uri}=require('./schema.cjs')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
process.chdir(__dirname)
const name='citizen_test_'+new ObjectId().toHexString()
const c=new MongoClient(uri),db=c.db(name),port=4202
const root='http://127.0.0.1:'+port+'/api/'
let server
async function run(){
 await setup(db)
 const categoryId=new ObjectId(), citizenId=new ObjectId(),password=randomUUID()
 const hash=await require('bcryptjs').hash(password,6)
 const admins=Array.from({length:25},(_,i)=>({_id:new ObjectId(),fullName:'Admin '+i,email:'a'+i+'@example.test',role:'Administrator',passwordHash:hash,active:true}))
 await db.collection('USERS').insertMany([...admins,{...admins[0],_id:citizenId,email:'c@example.test',role:'Citizen'}])
 await db.collection('CATEGORIES').insertOne({_id:categoryId,name:'Roads',active:true})
 const start=Date.now()-86400000
 const reports=Array.from({length:10000},(_,i)=>({_id:new ObjectId(),reportNumber:'R-'+randomUUID(),categoryId,citizenId,location:{type:'Point',coordinates:[31,30]},status:i%2?'Submitted':'Under Review',title:'حفرة أمام مدخل المدرسة في الشارع الرئيسي '+i,description:'Near the crossing',createdAt:new Date(start+i*1000),photos:[],isEmergency:i%10===0}))
 await db.collection('REPORTS').insertMany(reports)
 await db.collection('STATUS_HISTORY').insertMany(reports.flatMap((r,i)=>{
  const first={reportId:r._id,changedBy:citizenId,changedAt:r.createdAt,oldStatus:null,newStatus:'Submitted'}
  return i%2?[first]:[first,{...first,changedBy:admins[i%25]._id,changedAt:new Date(+r.createdAt+500),oldStatus:'Submitted',newStatus:'Under Review'}]
 }))
 server=spawn(process.execPath,['server.cjs'],{env:{...process.env,PORT:String(port),TEST_DB:name},stdio:['ignore','pipe','inherit'],windowsHide:true})
 await Promise.race([once(server.stdout,'data'),delay(15000,null,{ref:false}).then(()=>{throw Error('Server startup timeout')})])
 const tokens=await Promise.all(admins.map(async a=>{
   const res=await fetch(root+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,password})})
   assert.equal(res.status,200);return (await res.json()).data.token
 }))
 const results={dashboard:[],timeline:[]}
 for(let round=0;round<8;round++){
  await Promise.all(tokens.map(async(token,i)=>{
   const list=(i+round)%2===0, item=reports[(round*25+i)*47]
   const t=performance.now()
   const res=await fetch(root+(list?'reports':'reports/'+item._id),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)})
   const json=await res.json()
   results[list?'dashboard':'timeline'].push(performance.now()-t)
   assert.equal(res.status,200)
   if(list)assert.equal(json.data.total,10000)
   else assert.equal(json.data.history.at(-1).newStatus,item.status)
  }))
 }
 for(const [key,times] of Object.entries(results)){
  times.sort((a,b)=>a-b)
  const p95=times[Math.ceil(times.length*.95)-1]
  console.log(key,'n',times.length,'p95_ms',Math.ceil(p95),'max_ms',Math.ceil(times.at(-1)))
  if(p95>=3000)process.exitCode=1
 }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 if(server&&server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 await db.dropDatabase();await c.close()
})
