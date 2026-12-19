const {reportsService}=require('./transactions.cjs')
const WEEK=168*3600000
function startClosure(client,name){
 const db=client.db(name), service=reportsService(client,name)
 let timer,running=false,again=false
 function schedule(ms){
   clearTimeout(timer)
   timer=setTimeout(check,Math.min(60000,Math.max(10,ms)))
   timer.unref()
 }
 async function check(){
   if(running){again=true;return}
   running=true
   let next=60000
   try{
     const cursor=db.collection('REPORTS').aggregate([
       {$match:{status:'Resolved'}},
       {$lookup:{from:'STATUS_HISTORY',localField:'_id',foreignField:'reportId',pipeline:[{$sort:{changedAt:-1,_id:-1}},{$limit:1}],as:'latest'}},
       {$unwind:'$latest'},{$match:{'latest.newStatus':'Resolved'}},{$project:{at:'$latest.changedAt'}}
     ])
     for await(const row of cursor){
       const remaining=row.at.getTime()+WEEK-Date.now()
       if(remaining>0){next=Math.min(next,remaining);continue}
       try{await service.closeExpired(row._id)}
       catch(e){if(!['STATUS_CONFLICT','TOO_EARLY'].includes(e.code))console.error('Closure failed',row._id,e.code)}
     }
   }catch(e){console.error('Closure scan failed',e.message)}
   finally{running=false;schedule(again?10:next);again=false}
 }
 check()
 return ()=>schedule(10)
}
module.exports={startClosure}
