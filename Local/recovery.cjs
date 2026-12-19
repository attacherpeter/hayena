'use strict'
const {MongoClient,ObjectId,BSON}=require('mongodb')
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os')
const crypto=require('node:crypto'),assert=require('node:assert/strict')
const {gzip,gunzip}=require('node:zlib'),{promisify}=require('node:util')
const {database,uri,definitions,setup}=require('./schema.cjs')
const root=path.resolve(process.env.HAYENA_BACKUPS||path.join(process.env.LOCALAPPDATA||os.homedir(),'Hayena','backups'))
const keys=Object.keys(definitions)
const day=()=>new Date().toISOString().slice(0,10)
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const photos=dbname=>path.join(__dirname,'private-files',dbname)
const references=s=>[...new Set([...s.REPORTS.flatMap(x=>x.photos||[]),...s.STATUS_HISTORY.flatMap(x=>x.proofPhotos||[])])].sort()
async function snapshot(client,dbname){
 const session=client.startSession({snapshot:true})
 try{
  const rows={}
  for(const k of keys)rows[k]=await client.db(dbname).collection(k).find({},{session}).sort({_id:1}).toArray()
  return rows
 }finally{await session.endSession()}
}
function validate(s){
 const ids=k=>new Set(s[k].map(x=>String(x._id)))
 const users=ids('USERS'),teams=ids('TEAMS'),cats=ids('CATEGORIES'),reports=ids('REPORTS')
 const statuses=new Map()
 for(const t of s.TEAMS)for(const m of t.memberIds)assert(users.has(String(m)),'Missing team member')
 for(const h of [...s.STATUS_HISTORY].sort((a,b)=>a.changedAt-b.changedAt||String(a._id).localeCompare(String(b._id)))){
   const id=String(h.reportId)
   assert(reports.has(id),'Orphan history')
   assert(h.changedBy===null||users.has(String(h.changedBy)),'Missing actor')
   assert.equal(h.oldStatus,statuses.get(id)??null,'History discontinuity')
   statuses.set(id,h.newStatus)
 }
 for(const r of s.REPORTS){
  assert(users.has(String(r.citizenId))&&cats.has(String(r.categoryId)),'Missing owner or category')
  assert(!r.teamId||teams.has(String(r.teamId)),'Missing team')
  assert.equal(statuses.get(String(r._id)),r.status,'Current status does not match history')
 }
 for(const n of s.NOTIFICATIONS)assert(users.has(String(n.userId))&&reports.has(String(n.reportId)),'Orphan notification')
 for(const file of references(s))assert(/^[a-f0-9-]{36}\.(jpg|png)$/.test(file),'Invalid photo filename')
}
async function audit(client,dbname){
 const db=client.db(dbname)
 for(const k of keys){
   const meta=await db.listCollections({name:k}).next()
   assert.deepEqual(meta?.options.validator,definitions[k].validator,k+' validator')
   assert.equal(meta.options.validationLevel??'strict','strict')
   assert.equal(meta.options.validationAction??'error','error')
   const ix=await db.collection(k).indexes()
   for(const expected of definitions[k].indexes){
     const actual=ix.find(i=>i.name===expected.name)
     assert.deepEqual(Object.entries(actual?.key||{}),Object.entries(expected.key),expected.name)
     assert.equal(!!actual.unique,!!expected.unique)
   }
   console.log(k,ix.length,'indexes',await db.collection(k).countDocuments(),'records')
 }
 const rows=await snapshot(client,dbname)
 validate(rows)
 for(const file of references(rows))await fs.access(path.join(photos(dbname),file))
 console.log('PASS validators, indexes, references, history and attachments')
 return rows
}
async function backup(client,dbname=database,base=root,scheduled=false){
 const stamp=day()
 const rows=await snapshot(client,dbname)
 validate(rows)
 const target=path.join(base,stamp+(scheduled?'-daily':'-'+new ObjectId().toHexString()))
 await fs.mkdir(base,{recursive:true,mode:0o700})
 const tmp=await fs.mkdtemp(path.join(base,'.building-'))
 const meta={version:1,at:new Date(),files:{},counts:{}}
 try{
  for(const k of keys){
    const file=k+'.bson.gz', bytes=await promisify(gzip)(Buffer.concat(rows[k].map(row=>BSON.serialize(row))))
    await fs.writeFile(path.join(tmp,file),bytes,{mode:0o600})
    meta.files[file]=hash(bytes);meta.counts[k]=rows[k].length
  }
  for(const file of references(rows)){
    const bytes=await fs.readFile(path.join(photos(dbname),file))
    await fs.writeFile(path.join(tmp,file),bytes,{mode:0o600})
    meta.files[file]=hash(bytes)
  }
  await fs.writeFile(path.join(tmp,'manifest.json'),JSON.stringify(meta,null,2))
  await fs.rename(tmp,target)
  console.log('Snapshot saved',target)
  return target
 }catch(e){
   if(path.dirname(tmp)===base&&path.basename(tmp).startsWith('.building-'))await fs.rm(tmp,{recursive:true,force:true})
   throw e
 }
}
async function readArchive(folder){
 const meta=JSON.parse(await fs.readFile(path.join(folder,'manifest.json'),'utf8'))
 assert.equal(meta.version,1)
 async function checked(file){
   const bytes=await fs.readFile(path.join(folder,file))
   assert.equal(hash(bytes),meta.files[file],'Backup checksum mismatch '+file)
   return bytes
 }
 const rows={}
 for(const k of keys){
  const buf=await promisify(gunzip)(await checked(k+'.bson.gz'))
  rows[k]=[]
  for(let off=0;off<buf.length;){
   const len=buf.readInt32LE(off)
   assert(len>=5&&off+len<=buf.length)
   rows[k].push(BSON.deserialize(buf.subarray(off,off+len)))
   off+=len
  }
  assert.equal(rows[k].length,meta.counts[k])
 }
 validate(rows)
 return {rows,checked}
}
async function restore(client,folder,trial=false){
 const {rows,checked}=await readArchive(folder)
 const name='hayena_restore_'+new ObjectId().toHexString()
 const db=client.db(name),dir=photos(name)
 assert.equal((await db.listCollections().toArray()).length,0)
 await fs.mkdir(path.dirname(dir),{recursive:true})
 await fs.mkdir(dir)
 let complete=false
 try{
  await setup(db)
  for(const k of keys)if(rows[k].length)await db.collection(k).insertMany(rows[k])
  for(const file of references(rows))await fs.writeFile(path.join(dir,file),await checked(file),{flag:'wx'})
  const copy=await audit(client,name)
  for(const k of keys)assert(hash(Buffer.concat(copy[k].map(x=>BSON.serialize(x))))===hash(Buffer.concat(rows[k].map(x=>BSON.serialize(x)))),k+' verification failed')
  for(const file of references(rows))assert.equal(hash(await fs.readFile(path.join(dir,file))),hash(await checked(file)))
  complete=true
  console.log('PASS restored six collections and',references(rows).length,'photos',trial?'(temporary verification)':name)
  return name
 }finally{
  if((trial||!complete)&&/^hayena_restore_[a-f0-9]{24}$/.test(name)&&path.dirname(dir)===path.join(__dirname,'private-files')){
    await db.dropDatabase();await fs.rm(dir,{recursive:true,force:true})
  }
 }
}
function daily(client){
 let running=false,last=''
 async function check(){
  const today=day()
  if(running||today===last)return
  running=true
  try{
   const manifest=path.join(root,today+'-daily','manifest.json')
   try{await fs.access(manifest)}catch(e){if(e.code!=='ENOENT')throw e;await backup(client,database,root,true)}
   last=today
  }catch(e){console.error('Backup failed, will retry in 10 minutes',e.message)}
  finally{running=false}
 }
 check();setInterval(check,600000).unref()
}
module.exports={backup,restore,audit,daily}
if(require.main===module){
 const client=new MongoClient(uri,{serverSelectionTimeoutMS:5000})
 async function run(){
  const [command,src]=process.argv.slice(2)
  if(command==='audit')return audit(client,database)
  if(command==='backup')return backup(client)
  if(command==='verify'||command==='restore'){
   const folder=src?path.resolve(src):path.join(root,(await Promise.all((await fs.readdir(root)).filter(s=>/^\d{4}-\d\d-\d\d-(daily|[a-f0-9]{24})$/.test(s)).map(async s=>({s,t:(await fs.stat(path.join(root,s))).mtimeMs})))).sort((a,b)=>b.t-a.t)[0]?.s||'no-backup')
   return restore(client,folder,command==='verify')
  }
  throw Error('Use audit | backup | verify [directory] | restore [directory]')
 }
 run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>client.close())
}
