'use strict';
const express=require('express'),path=require('node:path'),crypto=require('node:crypto')
const mongoose=require('mongoose')
const {uri}=require('./schema.cjs')
const app=express()
process.env.NODE_ENV='production'
process.env.JWT_SECRET ||= crypto.randomBytes(48).toString('hex')
const port=Number(process.env.PORT || 4197)
app.use(require('helmet')({referrerPolicy:{policy:'strict-origin-when-cross-origin'},contentSecurityPolicy:{directives:{
  scriptSrc:["'self'"],fontSrc:["'self'",'data:'],imgSrc:["'self'",'data:','blob:','https://tile.openstreetmap.org'],upgradeInsecureRequests:null
}}}))
app.use('/api/auth',require('express-rate-limit')({windowMs:60000,limit:60}),express.json({limit:'12kb'}))
app.use('/api/auth',(req,res,next)=>{
  res.set('Cache-Control','no-store')
  if(req.method==='POST'&&!req.is('application/json'))return res.sendStatus(415)
  next()
})
app.use('/api/auth',require('./api/src/modules/auth/auth.routes'))
app.use('/api',require('./citizen.cjs'))
app.use(require('./api/src/middleware/errorHandler'))
app.use(express.static(path.join(__dirname,'dist')))
const restored=process.env.HAYENA_RESTORE_DB
if(restored&&!/^hayena_restore_[a-f0-9]{24}$/.test(restored))throw Error('Invalid restored database name')
mongoose.connect(uri,{serverSelectionTimeoutMS:6000,...(/^citizen_test_[a-f0-9]{24}$/.test(process.env.TEST_DB||'')?{dbName:process.env.TEST_DB}:restored?{dbName:restored}:{})}).then(async()=>{
  const data=await mongoose.connection.db.listCollections({name:'USERS'}).next()
  if(!data?.options.validator)throw Error('Run node schema.cjs first')
  app.locals.reschedule=require('./closure.cjs').startClosure(mongoose.connection.getClient(),mongoose.connection.db.databaseName)
  const ssl=process.env.HAYENA_CERT||process.env.HAYENA_KEY
  const read=require('node:fs').readFileSync
  if(ssl&&(!process.env.HAYENA_CERT||!process.env.HAYENA_KEY))throw Error('Both HAYENA_CERT and HAYENA_KEY must be set')
  const listener=ssl?require('node:https').createServer({cert:read(process.env.HAYENA_CERT),key:read(process.env.HAYENA_KEY)},app):require('node:http').createServer(app)
  listener.listen(port,'127.0.0.1',()=>{
    console.log('Hayena '+(ssl?'https':'http')+'://127.0.0.1:'+port+'/#login')
    if(mongoose.connection.db.databaseName===require('./schema.cjs').database)require('./recovery.cjs').daily(mongoose.connection.getClient())
  })
}).catch(err=>{console.error(err.message);process.exit(1)})



