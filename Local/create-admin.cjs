'use strict'
const {MongoClient}=require('mongodb')
const {uri,database}=require('./schema.cjs')
const {z}=require('zod')
const client=new MongoClient(uri)
async function main(){
 const [name,email,password]=JSON.parse(await require('node:stream/consumers').text(process.stdin))
 const account={
   fullName:z.string().trim().min(2).max(100).parse(name),
   email:z.string().trim().email().toLowerCase().parse(email),
   role:'Administrator',active:true
 }
 if(typeof password!=='string'||password.length<8||password.length>100||Buffer.byteLength(password)>72)throw Error('Use at least 8 characters and at most 72 UTF-8 bytes.')
 account.passwordHash=await require('bcryptjs').hash(password,12)
 await client.db(/^citizen_test_[a-f0-9]{24}$/.test(process.env.TEST_DB||'')?process.env.TEST_DB:database).collection('USERS').insertOne(account)
 console.log('Administrator created. Sign in with your email and password.')
}
main().catch(e=>{console.error(e.code===11000?'Email already in use. Existing account unchanged.':e.name==='ZodError'?'Invalid name or email.':e.message);process.exitCode=1}).finally(()=>client.close())
