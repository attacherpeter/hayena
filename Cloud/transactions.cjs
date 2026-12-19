'use strict';
const {ObjectId}=require('mongodb');
const {randomUUID}=require('node:crypto');
const WEEK=168*3600000;
const member='Maintenance Member';
const transitions={
  review:['Submitted','Under Review','Administrator'],
  reject:['Under Review','Rejected','Administrator'],
  assign:['Under Review','Assigned','Administrator'],
  start:['Assigned','In Progress',member],
  resolve:['In Progress','Resolved',member],
  reopen:['Resolved','In Progress','Citizen'],
  close:['Resolved','Closed',null]
};
function check(ok,code){
  if(!ok) throw Object.assign(new Error(code),{code});
}
function oid(value){
  check(value instanceof ObjectId||(typeof value==='string'&&/^[a-f0-9]{24}$/i.test(value)),'INVALID_ID');
  return new ObjectId(value);
}
function reportsService(client,dbName='neighborhood_issues'){
  const db=client.db(dbName);
  const reports=db.collection('REPORTS'), users=db.collection('USERS');
  const history=db.collection('STATUS_HISTORY'), notifications=db.collection('NOTIFICATIONS');
  const atomic=work=>client.withSession(session=>session.withTransaction(
    ()=>work(session),{readConcern:{level:'snapshot'},writeConcern:{w:'majority'},readPreference:'primary'}
  ));
  async function actor(session,actorId,role){
    const _id=oid(actorId);
    check(await users.findOne({_id,role,active:true},{session,projection:{_id:1}}),'FORBIDDEN');
    return _id;
  }
  async function members(session,teamId){
    const team=await db.collection('TEAMS').findOne({_id:teamId,active:true},{session});
    check(team,'INACTIVE_TEAM');
    const ids=await users.distinct('_id',{_id:{$in:team.memberIds},role:member,active:true},{session});
    check(ids.length,'EMPTY_TEAM');
    return ids;
  }
  async function logAndNotify(session,report,event,recipients){
    const {insertedId}=await history.insertOne({reportId:report._id,...event},{session});
    const prefix=report.isEmergency?'URGENT - ':'';
    const label=event.oldStatus==='Resolved'&&event.newStatus==='In Progress'?'Reopened - In Progress':event.newStatus;
    const messages=[...new Set(recipients.map(String))].map(key=>({
      reportId:report._id,userId:oid(key),read:false,createdAt:event.changedAt,
      message:prefix+report.reportNumber+' - '+label+' - '+report.title
    }));
    check(messages.length,'NO_RECIPIENT');
    await notifications.insertMany(messages,{session});
    return {reportId:report._id,reportNumber:report.reportNumber,status:event.newStatus,
      eventId:insertedId,notificationCount:messages.length};
  }
  async function submit(actorId,input){
    const _id=new ObjectId(),reportNumber='R-'+randomUUID();
    return atomic(async session=>{
      const citizenId=await actor(session,actorId,'Citizen');
      const categoryId=oid(input.categoryId);
      check(await db.collection('CATEGORIES').findOne({_id:categoryId,active:true},{session}),'INVALID_CATEGORY');
      const admins=await users.distinct('_id',{role:'Administrator',active:true},{session});
      check(admins.length,'NO_ACTIVE_ADMIN');
      const report={_id,reportNumber,citizenId,categoryId,title:input.title,description:input.description,
        photos:input.photos??[],location:input.location,isEmergency:input.isEmergency??false,status:'Submitted',createdAt:new Date()};
      await reports.insertOne(report,{session});
      return logAndNotify(session,report,{changedBy:citizenId,changedAt:report.createdAt,oldStatus:null,newStatus:'Submitted'},admins);
    });
  }
  async function current(session,reportId,status){
    const report=await reports.findOne({_id:oid(reportId)},{session});
    check(report,'NOT_FOUND');
    check(report.status===status,'STATUS_CONFLICT');
    const last=await history.findOne({reportId:report._id},{session,sort:{changedAt:-1,_id:-1}});
    check(last&&last.newStatus===status,'HISTORY_MISMATCH');
    return {report,last};
  }
  function transition(action,actorId,reportId,input={}){
    const [oldStatus,newStatus,role]=transitions[action];
    return atomic(async session=>{
      const changedBy=role?await actor(session,actorId,role):null;
      const {report,last}=await current(session,reportId,oldStatus);
      const now=Date.now(),deadline=last.changedAt.getTime()+WEEK;
      const event={oldStatus,newStatus,changedBy,changedAt:new Date(Math.max(now,last.changedAt.getTime()+1))};
      const set={status:newStatus};
      const recipients=[report.citizenId];
      if(action==='assign'){
        set.teamId=oid(input.teamId);
        check(['Low','Normal','High','Urgent'].includes(input.priority),'INVALID_PRIORITY');
        set.priority=input.priority;
        recipients.push(...await members(session,set.teamId));
      }
      if(role===member){
        const ids=await members(session,report.teamId);
        check(ids.some(i=>i.equals(changedBy)),'FORBIDDEN');
      }
      if(action==='reject'||action==='resolve'||action==='reopen'){
        if(input.note!==undefined){
          check(typeof input.note==='string'&&input.note.trim(),'INVALID_NOTE');
          event.note=input.note.trim();
        }
        if(action==='reject') check(event.note,'REASON_REQUIRED');
        if(action==='resolve'){
          event.proofPhotos=input.proofPhotos??[];
          check(Array.isArray(event.proofPhotos)&&(event.note||event.proofPhotos.length),'EVIDENCE_REQUIRED');
        }
      }
      if(action==='reopen'){
        check(changedBy.equals(report.citizenId),'FORBIDDEN');
        check(now<deadline,'WINDOW_EXPIRED');
        recipients.push(...await members(session,report.teamId));
      }
      if(action==='close') check(now>=deadline,'TOO_EARLY');
      const change=await reports.updateOne({_id:report._id,status:oldStatus},{$set:set},{session});
      check(change.modifiedCount===1,'STATUS_CONFLICT');
      return logAndNotify(session,report,event,recipients);
    });
  }
  async function rate(actorId,reportId,score){
    check(Number.isInteger(score)&&score>=1&&score<=5,'INVALID_RATING');
    return atomic(async session=>{
      const user=await actor(session,actorId,'Citizen');
      const {report,last}=await current(session,reportId,'Resolved');
      check(user.equals(report.citizenId),'FORBIDDEN');
      check(Date.now()<last.changedAt.getTime()+WEEK,'WINDOW_EXPIRED');
      const r=await history.updateOne({_id:last._id,rating:{$exists:false}},{$set:{rating:score}},{session});
      check(r.modifiedCount===1,'ALREADY_RATED');
      return {eventId:last._id,rating:score};
    });
  }
  // Expose named operations only. closeExpired belongs to a trusted scheduler.
  return {submit,rate,
    review:(a,r)=>transition('review',a,r),
    reject:(a,r,note)=>transition('reject',a,r,{note}),
    assign:(a,r,teamId,priority)=>transition('assign',a,r,{teamId,priority}),
    start:(a,r)=>transition('start',a,r),
    resolve:(a,r,evidence)=>transition('resolve',a,r,evidence),
    reopen:(a,r,note)=>transition('reopen',a,r,{note}),
    closeExpired:r=>transition('close',null,r)};
}
module.exports={reportsService};

