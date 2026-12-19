'use strict'
const router=require('express').Router()
const mongoose=require('mongoose')
const {authorize}=require('./core/src/middleware/auth')
const wrap=require('./core/src/utils/asyncHandler')
const {reportsService}=require('./transactions.cjs')
const {z}=require('zod')
const admin=authorize('Administrator')
const db=()=>mongoose.connection.db
const send=(res,data)=>res.json({success:true,data})

async function queue(){
 const base=db()
 const [items,teams,categories]=await Promise.all([
   base.collection('REPORTS').find({},{projection:{title:1,reportNumber:1,createdAt:1,status:1,priority:1,isEmergency:1,categoryId:1,teamId:1}}).sort({isEmergency:-1,createdAt:1}).toArray(),
   base.collection('TEAMS').find({},{projection:{name:1}}).toArray(),
   base.collection('CATEGORIES').find({},{projection:{name:1}}).toArray()
 ])
 return {items,teams,categories,total:items.length}
}
router.get('/reports',admin,wrap(async(req,res)=>send(res,await queue())))
router.get('/dashboard/export',admin,wrap(async(req,res)=>{
 const {selectReports}=await import('./filters.mjs')
 const f=z.object({cat:z.string(),state:z.string(),priority:z.string(),query:z.string(),urgent:z.enum(['true','false']),from:z.string().datetime(),until:z.string().datetime()}).partial().strict().parse(req.query)
 const {items,teams,categories}=await queue()
 const names=new Map(categories.map(x=>[String(x._id),x.name]))
 const rows=selectReports(items,teams,f)
 function quote(value){
   const v=String(value??'')
   return '"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"'
 }
 const lines=rows.map(r=>[r.reportNumber,names.get(String(r.categoryId)),r.priority||'Unassigned',r.status,r.createdAt.toISOString()].map(quote).join(','))
 res.attachment('hayena-reports.csv').type('text/csv').send('\uFEFFReport number,Category,Priority,Status,Created at (UTC)\r\n'+lines.join('\r\n'))
}))
router.get('/teams',admin,wrap(async(req,res)=>{
 const base=db()
 const ids=await base.collection('USERS').distinct('_id',{role:'Maintenance Member',active:true})
 const teams=await base.collection('TEAMS').find({active:true,memberIds:{$in:ids}},{projection:{name:1}}).sort({name:1}).toArray()
 send(res,teams)
}))
const assignment=z.object({teamId:z.string().regex(/^[a-f0-9]{24}$/i),priority:z.enum(['Low','Normal','High','Urgent'])})
const rejection=z.object({reason:z.string().trim().min(1).max(500)})
for(const action of ['review','assign','reject']){
 router.post('/reports/:id/'+action,admin,wrap(async(req,res)=>{
   const svc=reportsService(mongoose.connection.getClient(),db().databaseName)
   const args=[String(req.user._id),req.params.id]
   if(action==='assign'){
     const {teamId,priority}=assignment.parse(req.body)
     args.push(teamId,priority)
   }
   if(action==='reject')args.push(rejection.parse(req.body).reason)
   send(res,await svc[action](...args))
 }))
}
module.exports=router

