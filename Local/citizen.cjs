'use strict'
const router=require('express').Router()
const mongoose=require('mongoose')
const {ObjectId}=require('mongodb')
const {randomUUID}=require('node:crypto')
const path=require('node:path'), fs=require('node:fs/promises')
const multer=require('multer')
const {authenticate,authorize}=require('./api/src/middleware/auth')
const wrap=require('./api/src/utils/asyncHandler')
const AppError=require('./api/src/utils/AppError')
const {reportsService}=require('./transactions.cjs')
const db=()=>mongoose.connection.db
const service=()=>reportsService(mongoose.connection.getClient(),db().databaseName)
const folder=()=>path.join(__dirname,'private-files',db().databaseName)
const col=name=>db().collection(name)
const id=s=>{
 if(!/^[0-9a-f]{24}$/i.test(s))throw new AppError('Invalid ID',400)
 return new ObjectId(s)
}
const send=(res,data)=>res.json({success:true,data})
const upload=multer({storage:multer.memoryStorage(),limits:{files:5,fileSize:5242880,fields:9,fieldSize:12000}})
router.use(authenticate,authorize('Citizen','Administrator','Maintenance Member'),require('express').json({limit:'12kb'}),(req,res,next)=>{
 res.set('Cache-Control','no-store');req.owner=id(String(req.user._id));next()
})
router.use(require('./admin.cjs'))
router.use(require('./directory.cjs'))
async function withImages(req,save){
 const files=(req.files||[]).map(file=>{
 const hex=file.buffer.subarray(0,8).toString('hex')
 const ext=hex.startsWith('ffd8ff')?'jpg':hex==='89504e470d0a1a0a'?'png':null
 if(!ext)throw new AppError('JPEG or PNG only',400)
 return {name:randomUUID()+'.'+ext,buffer:file.buffer}
 })
 const saved=[]
 let result
 try{
   if(files.length)await fs.mkdir(folder(),{recursive:true})
   for(const file of files){
     await fs.writeFile(path.join(folder(),file.name),file.buffer,{flag:'wx'})
     saved.push(file.name)
   }
   result=await save(saved)
 }catch(err){
   if(!err.hasErrorLabel?.('UnknownTransactionCommitResult'))await Promise.allSettled(saved.map(name=>fs.unlink(path.join(folder(),name))))
   throw err
 }
 return result
}

const maintenance=authorize('Maintenance Member')
async function myTeams(req){
 return col('TEAMS').find({memberIds:req.owner,active:true},{projection:{name:1}}).sort({name:1}).toArray()
}
router.get('/reports/team-tasks',maintenance,wrap(async(req,res)=>{
 const teams=await myTeams(req)
 const filter={teamId:{$in:teams.map(t=>t._id)},status:{$in:['Assigned','In Progress']}}
 if(req.query.history==='true')filter.status.$in.push('Resolved','Closed')
 const items=await col('REPORTS').aggregate([
  {$match:filter},
  {$project:{reportNumber:1,title:1,status:1,priority:1,isEmergency:1,teamId:1,createdAt:1,categoryId:1}},
  {$lookup:{from:'STATUS_HISTORY',localField:'_id',foreignField:'reportId',pipeline:[{$sort:{changedAt:-1,_id:-1}},{$limit:1},{$project:{changedAt:1,oldStatus:1}}],as:'events'}},
  {$set:{last:{$first:'$events'}}},{$unset:'events'}
 ]).toArray()
 if(req.query.history!=='true')return send(res,items)
 const categories=await col('CATEGORIES').find({},{projection:{name:1}}).toArray()
 send(res,{items,teams,categories})
}))
router.post('/reports/:id/start',maintenance,wrap(async(req,res)=>{
 const report=await own(req)
 send(res,await service().start(req.owner,report._id))
}))
router.post('/reports/:id/resolve',maintenance,upload.array('proofPhotos',5),wrap(async(req,res)=>{
 const report=await own(req)
 const raw=req.body?.note??''
 if(typeof raw!=='string'||raw.length>1500)throw new AppError('Invalid note',400)
 const note=raw.trim()
 if(!note&&!req.files?.length)throw new AppError('Evidence required',400)
 const result=await withImages(req,proofPhotos=>service().resolve(req.owner,report._id,{note:note||undefined,proofPhotos}))
 req.app.locals.reschedule()
 send(res,result)
}))
const citizen=authorize('Citizen')
router.get('/categories',citizen,wrap(async(req,res)=>send(res,await col('CATEGORIES').find({active:true}).sort({name:1}).toArray())))
router.post('/reports',citizen,upload.array('photos',5),wrap(async(req,res)=>{
 const {title,description,categoryId,latitude,longitude,isEmergency}=req.body
 const valid=(n,b)=>['string','number'].includes(typeof n)&&String(n).trim()&&Number.isFinite(+n)&&Math.abs(+n)<=b
 const errors=[]
 if(typeof title!=='string'||!title.trim()||title.length>120)errors.push('title')
 if(typeof description!=='string'||!description.trim()||description.length>1500)errors.push('description')
 if(!valid(latitude,90))errors.push('latitude')
 if(!valid(longitude,180))errors.push('longitude')
 if(typeof categoryId!=='string'||!/^[a-f0-9]{24}$/i.test(categoryId))errors.push('categoryId')
 if(![true,false,'true','false',undefined].includes(isEmergency))errors.push('isEmergency')
 if(errors.length)return res.status(400).json({success:false,fields:errors})
 const result=await withImages(req,saved=>service().submit(req.owner,{categoryId:id(categoryId),title:title.trim(),description:description.trim(),
     isEmergency:String(isEmergency)==='true',location:{type:'Point',coordinates:[+longitude,+latitude]},photos:saved}))
 send(res.status(201),{...result,report:await col('REPORTS').findOne({_id:result.reportId})})
}))
router.get('/reports/mine',citizen,wrap(async(req,res)=>send(res,await col('REPORTS').find({citizenId:req.owner}).sort({createdAt:-1}).toArray())))
async function own(req){
 const filter={_id:id(req.params.id)}
 if(req.user.role==='Citizen')filter.citizenId=req.owner
 else if(req.user.role==='Maintenance Member')filter.teamId={$in:(await myTeams(req)).map(t=>t._id)}
 else if(req.user.role!=='Administrator')throw new AppError('Access denied',403)
 const row=await col('REPORTS').findOne(filter)
 if(row&&req.user.role==='Maintenance Member')delete row.citizenId
 if(!row)throw new AppError('Report not found',404)
 return row
}
router.get('/reports/:id',wrap(async(req,res)=>{
 const report=await own(req)
 const history=await col('STATUS_HISTORY').find({reportId:report._id},{projection:{changedBy:0}}).sort({changedAt:1,_id:1}).toArray()
 report.categoryId=await col('CATEGORIES').findOne({_id:report.categoryId},{projection:{name:1}})
 if(report.teamId)report.teamId=await col('TEAMS').findOne({_id:report.teamId},{projection:{name:1}})
 const author=req.user.role==='Administrator'?await col('USERS').findOne({_id:report.citizenId},{projection:{fullName:1}}):undefined
 send(res,{report,history,author})
}))
router.get('/reports/:id/photo/:name',wrap(async(req,res)=>{
 const row=await own(req),name=req.params.name
 if(!/^[a-f0-9-]{36}\.(png|jpg)$/.test(name)||(!row.photos?.includes(name)&&!await col('STATUS_HISTORY').findOne({reportId:row._id,proofPhotos:name})))throw new AppError('Not found',404)
 res.sendFile(name,{root:folder()})
}))
for(const action of ['rate','reopen'])router.post('/reports/:id/'+action,citizen,wrap(async(req,res)=>{
 const report=await own(req)
 send(res,await service()[action](req.owner,report._id,action==='rate'?req.body?.rating:req.body?.note))
}))
router.get('/notifications',wrap(async(req,res)=>send(res,await col('NOTIFICATIONS').find({userId:req.owner}).sort({createdAt:-1}).toArray())))
router.patch('/notifications/:id/read',wrap(async(req,res)=>{
 const row=await col('NOTIFICATIONS').findOneAndUpdate({_id:id(req.params.id),userId:req.owner},{$set:{read:true}},{returnDocument:'after'})
 if(!row)throw new AppError('Not found',404)
 send(res,row)
}))
router.use((err,req,res,next)=>{
 const codes={EVIDENCE_REQUIRED:400,NOT_FOUND:404,INVALID_PRIORITY:400,REASON_REQUIRED:400,HISTORY_MISMATCH:409,INVALID_ID:400,INVALID_CATEGORY:400,INVALID_NOTE:400,INVALID_RATING:400,FORBIDDEN:403,STATUS_CONFLICT:409,ALREADY_RATED:409,WINDOW_EXPIRED:409,NO_ACTIVE_ADMIN:503,INACTIVE_TEAM:409,EMPTY_TEAM:409}
 if(err.code==='INVALID_CATEGORY')return res.status(400).json({success:false,fields:['categoryId']})
 if(err instanceof multer.MulterError||err.message==='JPEG or PNG only')return res.status(400).json({success:false,message:'INVALID_FILE',fields:[req.path.endsWith('/resolve')?'proofPhotos':'photos']})
 if(codes[err.code])return res.status(codes[err.code]).json({success:false,message:err.code})
 next(err)
})
module.exports=router

