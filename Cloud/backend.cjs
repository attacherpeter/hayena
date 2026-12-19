'use strict'
process.env.NODE_ENV='production'
const express=require('express'),mongoose=require('mongoose')
const {uri,database,setup}=require('./schema.cjs')
const {closeDue}=require('./closure.cjs')
const app=express()
app.set('trust proxy',1)
let ready,lastScan=0
async function connect(){
 if(!uri||!process.env.ADMIN_HASH||process.env.JWT_SECRET?.length<40||!process.env.JWT_SECRET)throw Error('Configuration missing')
 await mongoose.connect(uri,{dbName:database,maxPoolSize:5,serverSelectionTimeoutMS:8000,autoIndex:false,autoCreate:false})
 const db=mongoose.connection.db
 if(!await db.collection('USERS').findOne({role:'Administrator',active:true})){
  await setup(db)
  for(const name of ['Street Lighting','Water Supply','Drainage','Waste Collection','Roads'])
   await db.collection('CATEGORIES').updateOne({name},{$setOnInsert:{active:true}},{upsert:true})
  await db.collection('USERS').updateOne({email:'admin@hayena.example'},{$setOnInsert:{active:true,fullName:'Hayena Admin',role:'Administrator',passwordHash:process.env.ADMIN_HASH}},{upsert:true})
 }
}
app.get('/api/health',(req,res)=>res.json({service:'hayena',configured:Boolean(uri&&process.env.ADMIN_HASH&&process.env.JWT_SECRET)}))
app.use(async(req,res,next)=>{
 const cron=req.path==='/api/close-due'
 if(cron&&(!process.env.CRON_SECRET||req.headers.authorization!=='Bearer '+process.env.CRON_SECRET))return res.sendStatus(403)
 try{
  ready ||= connect().catch(e=>{ready=null;throw e})
  await ready
  if(cron||Date.now()-lastScan>60000){
   lastScan=Date.now()
   await closeDue(mongoose.connection.getClient(),database)
  }
  if(cron)return res.sendStatus(200)
 }catch(e){console.error('Database unavailable',e.name,e.code);return res.status(503).json({success:false,message:'Service unavailable'})}
 next()
})
app.use(require('helmet')({referrerPolicy:{policy:'strict-origin-when-cross-origin'},contentSecurityPolicy:{directives:{
  scriptSrc:["'self'"],fontSrc:["'self'",'data:'],imgSrc:["'self'",'data:','blob:','https://tile.openstreetmap.org'],upgradeInsecureRequests:null
}}}))
app.use('/api/auth',require('express-rate-limit')({windowMs:60000,limit:60}),express.json({limit:'12kb'}))
app.use('/api/auth',(req,res,next)=>{
  res.set('Cache-Control','no-store')
  if(req.method==='POST'&&!req.is('application/json'))return res.sendStatus(415)
  next()
})
app.use('/api/auth',require('./core/src/modules/auth/auth.routes'))
app.use('/api',require('./citizen.cjs'))
app.use(require('./core/src/middleware/errorHandler'))

module.exports=app
