'use strict';
const { MongoClient, ObjectId } = require('mongodb');
const { createHash, randomBytes, scryptSync } = require('node:crypto');
const assert = require('node:assert/strict');
const { uri, database, definitions } = require('./schema.cjs');
const client = new MongoClient(uri,{serverSelectionTimeoutMS:8000});
const db = client.db(database);
const id = key => new ObjectId(createHash('sha256').update('neighborhood.demo.v1/'+key).digest('hex').slice(0,24));
const hour = 3600000;
const rows = Object.fromEntries(Object.keys(definitions).map(name=>[name,[]]));
function add(name,key,fields) {
  const doc={_id:id(name+'/'+key),...fields};
  rows[name].push(doc);
  return doc;
}
function account(key,fullName,role){
  // These are display records. No usable password is distributed.
  const salt=randomBytes(16);
  const digest=scryptSync(randomBytes(32),salt,64);
  return add('USERS',key,{fullName,email:key+'@example.test',role,active:true,
    passwordHash:['scrypt',16384,8,1,salt.toString('hex'),digest.toString('hex')].join('$')});
}
const admin=account('admin','Mona Adel','Administrator');
const citizens=['Ahmed Samir','Salma Nabil','Omar Tarek'].map((name,i)=>account('citizen'+(i+1),name,'Citizen'));
const teams=['Electrical Repairs','Water and Drainage','Street Services'].map((name,i)=>{
  const member=account('worker'+(i+1),['Karim Ali','Dina Hassan','Youssef Eid'][i],'Maintenance Member');
  return add('TEAMS',i,{name,memberIds:[member._id],active:true});
});
const categories=['Street Lighting','Water Supply','Drainage','Waste Collection','Roads'].map((name,i)=>add('CATEGORIES',i,{name,active:true}));
const standard=['Submitted','Under Review','Assigned','In Progress','Resolved','Closed'];
// Coordinates are illustrative, in longitude / latitude order. Ages are hours before first run.
const cases=[
  ['Water leaking near the square','Water is spreading across the footpath.',1,0,null,null,31.235,30.044,true,[1]],
  ['Missed waste collection','The bins beside the park are full.',3,1,null,null,31.248,30.052,false,[8,5]],
  ['Pothole at the crossing','The road surface has collapsed beside the crossing.',4,2,2,'High',31.225,30.061,false,[26,23,20]],
  ['Blocked street drain','Rainwater is covering the entrance to the market.',2,1,1,'Urgent',31.26,30.048,true,[36,34,32,30]],
  ['Broken park light','The lamp beside the north gate stays dark.',0,2,0,'Normal',31.23,30.055,false,[60,58,56,52,24],'Replaced the lamp and tested the switch.',5],
  ['Overflowing recycling bin','The recycling point needs an extra collection.',3,0,2,'Low',31.28,30.071,false,[220,216,210,204,192,24],'Emptied the bins and cleared the pavement.',4],
  ['Second report for the same leak','The water leak at the square is still visible.',1,2,null,null,31.235,30.044,false,[0.8,0.6,0.4]],
  ['Flickering streetlight','The lamp near the library turns off intermittently.',0,0,0,'High',31.255,30.033,false,[96,94,90,82,48,12],'Replaced the lamp and tested it.']
];
function buildReports(anchor){
  cases.forEach(([title,description,cat,owner,t,priority,lon,lat,isEmergency,ages,repair,rating],i)=>{
    const number='DEMO-'+String(i+1).padStart(3,'0');
    const citizen=citizens[owner], team=teams[t];
    const path=standard.slice(0,ages.length);
    if(number==='DEMO-007') path[2]='Rejected';
    if(number==='DEMO-008') path[5]='In Progress';
    const time=j=>new Date(anchor-ages[j]*hour);
    const report=add('REPORTS',number,{reportNumber:number,title,description,citizenId:citizen._id,
      categoryId:categories[cat]._id,location:{type:'Point',coordinates:[lon,lat]},photos:[],
      isEmergency,status:path.at(-1),createdAt:time(0),...(team?{teamId:team._id,priority}:{})});
    path.forEach((status,j)=>{
      const old=path[j-1]??null, reopened=old==='Resolved'&&status==='In Progress';
      const by=!j||reopened?citizen._id:status==='Closed'?null:
        ['Resolved','In Progress'].includes(status)?team.memberIds[0]:admin._id;
      const key=number+'/'+j;
      const details=status==='Rejected'?{note:'Duplicate of DEMO-001.'}:reopened?{note:'The lamp is flickering again.'}:
        status==='Resolved'?{note:repair,...(rating?{rating}:{})}:{};
      if(old==='Resolved') assert(reopened?ages[j-1]-ages[j]<168:ages[j-1]-ages[j]===168);
      add('STATUS_HISTORY',key,{reportId:report._id,changedBy:by,oldStatus:old,newStatus:status,changedAt:time(j),...details});
      const recipients=[j?citizen._id:admin._id];
      if(status==='Assigned'||reopened) recipients.push(...team.memberIds);
      recipients.forEach((userId,k)=>add('NOTIFICATIONS',key+'/'+k,{userId,reportId:report._id,
        message:(!j&&isEmergency?'URGENT - ':'')+number+' - '+(reopened?'Reopened - In Progress':status)+' - '+title,
        read:ages[j]>24,createdAt:time(j)}));
    });
  });
}
async function seed(){
  const metadata=await db.listCollections().toArray();
  for(const [name,def] of Object.entries(definitions)){
    assert.deepEqual(metadata.find(c=>c.name===name)?.options.validator,def.validator,'Check schema for '+name);
  }
  const first=await db.collection('REPORTS').findOne({_id:id('REPORTS/DEMO-001')});
  buildReports(first?first.createdAt.getTime()+hour:Date.now());
  // Check every ID and unique business key before writing. Never overwrite edited records.
  const pending={};
  for(const [name,docs] of Object.entries(rows)){
    const filter=[{_id:{$in:docs.map(d=>d._id)}}];
    const key={USERS:'email',REPORTS:'reportNumber'}[name];
    if(key) filter.push({[key]:{$in:docs.map(d=>d[key])}});
    const saved=await db.collection(name).find({$or:filter}).toArray();
    for(const old of saved){
      const wanted=docs.find(d=>d._id.equals(old._id));
      if(!wanted) throw Error('Reserved demo key already used in '+name);
      if(name==='USERS') wanted.passwordHash=old.passwordHash;
      try{assert.deepEqual(old,wanted)}catch{throw Error('Existing demo data changed in '+name+'. No overwrite.')}
    }
    pending[name]=docs.filter(d=>!saved.some(o=>o._id.equals(d._id)));
  }
  await client.withSession(session=>session.withTransaction(async()=>{
  for(const [name,list] of Object.entries(pending)){
    if(list.length) await db.collection(name).insertMany(list,{session});

  }
  }), {writeConcern:{w:"majority"}});
  console.log("New documents:",Object.values(pending).flat().length);
  for(const [name,docs] of Object.entries(rows)){
    const stored=await db.collection(name).find({_id:{$in:docs.map(d=>d._id)}}).toArray();
    assert.equal(stored.length,docs.length);
    for(const doc of docs)assert.deepEqual(stored.find(s=>s._id.equals(doc._id)),doc);
  }
  const results=await db.collection('REPORTS').aggregate([
    {$match:{_id:{$in:rows.REPORTS.map(r=>r._id)}}},
    {$lookup:{from:'STATUS_HISTORY',localField:'_id',foreignField:'reportId',as:'events'}},
    {$sort:{reportNumber:1}}
  ]).toArray();
  for(const report of results){
    const history=report.events.sort((a,b)=>a.changedAt-b.changedAt);
    assert.equal(report.status,history.at(-1).newStatus);
    history.forEach((h,i)=>assert.equal(h.oldStatus,history[i-1]?.newStatus??null));
    console.log(report.reportNumber,history.map(h=>h.newStatus).join(' -> '));
  }
  console.log('Verified',Object.values(rows).flat().length,'demo documents.');
}
seed().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>client.close());
