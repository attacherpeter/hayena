const assert=require('assert/strict'),crypto=require('crypto'),mongoose=require('mongoose')
process.env.MONGODB_URI='mongodb://127.0.0.1:27018/?replicaSet=hoodRS'
process.env.ADMIN_HASH=require('bcryptjs').hashSync(crypto.randomUUID(),10)
process.env.JWT_SECRET=crypto.randomBytes(40).toString('hex')
const schema=require('./schema.cjs')
const name=schema.database='citizen_test_'+crypto.randomBytes(12).toString('hex')
const s=require('./backend.cjs').listen(0,'127.0.0.1',async()=>{
 try{
 const base='http://127.0.0.1:'+s.address().port+'/api/'
 let token=''
 async function call(path,data,status=200){
  const form=data instanceof FormData
  const r=await fetch(base+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,...form?{}:{'Content-Type':'application/json'}},body:form?data:JSON.stringify(data)})
  console.log(path,r.status)
  assert.equal(r.status,status)
  if(r.headers.get('content-type').includes('image'))return Buffer.from(await r.arrayBuffer())
  return (await r.json()).data
 }
 async function login(){
 const data={email:crypto.randomUUID()+'@example.org',fullName:'Cloud QA',password:crypto.randomUUID()}
 await call('auth/register',data,201)
 token=(await call('auth/login',data)).token
 }
 await login()
 const form=new FormData()
 for(const [k,v] of Object.entries({title:'QA test',description:'Image test',latitude:30,longitude:31,categoryId:(await call('categories'))[0]._id}))form.append(k,v)
 const bytes=require('fs').readFileSync('neighborhood.png')
 form.append('photos',new Blob([bytes],{type:'image/png'}),'sample.png')
 const {report}=await call('reports',form,201)
 const path='reports/'+report._id+'/photo/'+report.photos[0]
 assert(bytes.equals(await call(path)))
 await login()
 await call(path,undefined,404)
 }catch(e){console.error(e.message);process.exitCode=1}finally{
 if(mongoose.connection.db?.databaseName===name)await mongoose.connection.db.dropDatabase()
 await mongoose.disconnect();s.close()
 }
})

