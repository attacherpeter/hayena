'use strict'
const {MongoClient,ObjectId}=require('mongodb')
const {uri,database}=require('./schema.cjs')
const {z}=require('zod')
const client=new MongoClient(uri)
const db=client.db(/^citizen_test_[a-f0-9]{24}$/.test(process.env.TEST_DB||'')?process.env.TEST_DB:database)
const teams=db.collection('TEAMS')
async function main(){
 if(process.argv[2]==='--teams'){
   console.log(JSON.stringify(await teams.find({active:true},{projection:{name:1}}).sort({name:1}).toArray()))
   return
 }
 const raw=JSON.parse(await require('node:stream/consumers').text(process.stdin))
 const [fullName,email,password,teamId]=z.tuple([z.string().trim().min(2).max(100),z.string().trim().email().toLowerCase(),z.string().min(8).max(72),z.string().regex(/^[a-f0-9]{24}$/)]).parse(raw)
 if(Buffer.byteLength(password)>72)throw Error('Use at most 72 UTF-8 bytes.')
 const passwordHash=await require('bcryptjs').hash(password,12)
 await client.withSession(session=>session.withTransaction(async()=>{
   const {insertedId}=await db.collection('USERS').insertOne({fullName,email,passwordHash,role:'Maintenance Member',active:true},{session})
   const result=await teams.updateOne({_id:new ObjectId(teamId),active:true},{$addToSet:{memberIds:insertedId}},{session})
   if(result.modifiedCount!==1)throw Error('Active team not found. Account was not created.')
 }))
 console.log('Account linked to the team. Sign in with your email and password.')
}
main().catch(e=>{console.error(e.code===11000?'Email in use. Existing account unchanged.':e.name==='ZodError'?'Check name, email, password length and team.':e.message);process.exitCode=1}).finally(()=>client.close())
