const {reportsService}=require('./transactions.cjs')
const WEEK=168*3600000
async function closeDue(client,name){
 const db=client.db(name), service=reportsService(client,name)
 const cursor=db.collection('REPORTS').aggregate([
       {$match:{status:'Resolved'}},
       {$lookup:{from:'STATUS_HISTORY',localField:'_id',foreignField:'reportId',pipeline:[{$sort:{changedAt:-1,_id:-1}},{$limit:1}],as:'latest'}},
       {$unwind:'$latest'},{$match:{'latest.newStatus':'Resolved'}},{$project:{at:'$latest.changedAt'}}
     ])
     for await(const row of cursor){
       const remaining=row.at.getTime()+WEEK-Date.now()
       if(remaining>0)continue
       try{await service.closeExpired(row._id)}
       catch(e){if(!['STATUS_CONFLICT','TOO_EARLY'].includes(e.code))console.error('Closure failed',row._id,e.code)}
     }
}
module.exports={closeDue}
