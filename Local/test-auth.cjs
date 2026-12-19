const {MongoClient,ObjectId}=require('mongodb'),{uri,database}=require('./schema.cjs')
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto')
const c=new MongoClient(uri),users=c.db(database).collection('USERS')
const call=async(route,code,data,token)=>{
 const r=await fetch('http://127.0.0.1:4197/api/auth/'+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined})
 const body=await r.json()
 assert.equal(r.status,code,route+' '+body.message)
 console.log(route,code)
 return body.data
}
async function run(){
 for(const phone of ['', '01000000000']){
 const email='qa-'+randomUUID()+'@example.test',password=randomUUID()
 const signup={email,fullName:'QA Hayena',phone,password}
 const {user}=await call('register',201,signup)
 const filter={_id:new ObjectId(user.id),email}
 try{
 assert.equal(user.role,'Citizen')
 const dbUser=await users.findOne(filter)
 assert.equal(dbUser.phone||'',phone)
 assert.ok(dbUser.passwordHash!==password&&!dbUser.password)
 await call('register',409,signup)
 await call('login',401,{email,password:'wrong'})
 const login=await call('login',200,{email,password})
 assert.equal((await call('me',200,null,login.token)).user.id,user.id)
 await call('me',401,null,'invalid')
 }finally{await users.deleteOne(filter)}
 }
 console.log('Accounts after test',await users.countDocuments())
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>c.close())


