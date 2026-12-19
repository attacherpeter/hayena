const router=require('express').Router()
const {ObjectId}=require('mongodb')
const mongoose=require('mongoose')
const bcrypt=require('bcryptjs')
const {z}=require('zod')
const wrap=require('./core/src/utils/asyncHandler')
const {authorize}=require('./core/src/middleware/auth')
const AppError=require('./core/src/utils/AppError')
const admin=authorize('Administrator')
const db=()=>mongoose.connection.db
const send=(res,data)=>res.json({success:true,data})
const id=z.string().regex(/^[a-f0-9]{24}$/i).transform(x=>new ObjectId(x))
const profile=z.object({fullName:z.string().trim().min(2).max(100),phone:z.string().trim().max(25).regex(/^(?:[+]?\d[\d ()-]{5,23}\d)?$/).optional()}).strict()
const user=profile.extend({role:z.enum(['Citizen','Administrator','Maintenance Member']),active:z.boolean(),email:z.string().trim().email().toLowerCase()})
const named=z.object({name:z.string().trim().min(2).max(100),active:z.boolean()}).strict()
const schemas={users:user,teams:named.extend({memberIds:z.array(id)}),categories:named}
const publicFields={projection:{passwordHash:0}}
function fields(data){
 const set={...data}
 if(data.phone===''){delete set.phone;return {$set:set,$unset:{phone:''}}}
 return {$set:set}
}
router.patch('/users/me',wrap(async(req,res)=>{
 const data=profile.parse(req.body)
 const updated=await db().collection('USERS').findOneAndUpdate({_id:req.owner},fields(data),{...publicFields,returnDocument:'after'})
 send(res,{...updated,id:updated._id})
}))
router.get('/directory',admin,wrap(async(req,res)=>{
 const data={}
 for(const k of Object.keys(schemas))data[k]=await db().collection(k.toUpperCase()).find({},publicFields).sort({name:1,fullName:1}).toArray()
 send(res,data)
}))
async function protectWork(team,session){
 const d=db()
 const active=team.active&&await d.collection('USERS').findOne({_id:{$in:team.memberIds},active:true,role:'Maintenance Member'},{session})
 if(!active&&await d.collection('REPORTS').findOne({teamId:team._id,status:{$in:['Assigned','In Progress','Resolved']}},{session}))throw new AppError('TEAM_IN_USE',409)
}
for(const [key,schema] of Object.entries(schemas)){
 for(const create of [true,false]){
 router[create?'post':'patch']('/'+key+(create?'':'/:id'),admin,wrap(async(req,res)=>{
   const d=db(),coll=d.collection(key.toUpperCase())
   const _id=create?new ObjectId():id.parse(req.params.id)
   const data=key==='users'&&create?user.extend({password:z.string().min(8).refine(s=>Buffer.byteLength(s)<=72)}).parse(req.body):(create?schema:schema.partial()).parse(req.body)

   if(create&&key==='users'){data.passwordHash=await bcrypt.hash(data.password,12);delete data.password}
   if(!Object.keys(data).length)throw new AppError('Empty change',400)
   await mongoose.connection.getClient().withSession(session=>session.withTransaction(async()=>{
     const prev=create?{}:await coll.findOne({_id},{session})
     if(!prev)throw new AppError('Not found',404)
     const next={...prev,...data,_id}
     if(key==='users'&&_id.equals(req.owner)&&(!next.active||next.role!=='Administrator'))throw new AppError('SELF_CHANGE',409)
     if(key==='teams'){
       const count=await d.collection('USERS').countDocuments({_id:{$in:next.memberIds},role:'Maintenance Member'},{session})
       if(count!==next.memberIds.length)throw new AppError('INVALID_MEMBERS',400)
       await protectWork(next,session)
     }
     if(create){const row={...data,_id};if(row.phone==='')delete row.phone;await coll.insertOne(row,{session})}
     else await coll.updateOne({_id},fields(data),{session})
     if(key==='users'&&prev.role==='Maintenance Member'&&(next.role!==prev.role||!next.active)){
       const teams=d.collection('TEAMS')
       for(const team of await teams.find({memberIds:_id},{session}).toArray()){
         if(next.role!==prev.role)await teams.updateOne({_id:team._id},{$pull:{memberIds:_id}},{session})
         await protectWork(team,session)
       }
     }
   }))
   send(res.status(create?201:200),await coll.findOne({_id},publicFields))
 }))
 }
}
module.exports=router

