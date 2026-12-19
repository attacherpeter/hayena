'use strict';
const {MongoClient,ObjectId,BSON}=require('mongodb');
const {createHash,randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const {uri,database,setup,definitions}=require('./schema.cjs');
const client=new MongoClient(uri,{serverSelectionTimeoutMS:6000});

// Read only. Compare complete documents without printing account information.
async function snapshot(){
  const result={};
  for(const name of Object.keys(definitions)){
    const hash=createHash('sha256');
    let count=0;
    for await(const doc of client.db(database).collection(name).find({}).sort({_id:1})){
      count++;
      hash.update(BSON.serialize(doc));
    }
    result[name]={count,hash:hash.digest('hex')};
  }
  return result;
}

async function demo(){
  const before=await snapshot();
  const sandbox='crud_demo_'+randomUUID().replaceAll('-','');
  const db=client.db(sandbox);
  assert.notEqual(sandbox,database);
  assert.equal((await db.listCollections().toArray()).length,0);
  try{
    await setup(db);
    const reports=db.collection('REPORTS');
    const history=db.collection('STATUS_HISTORY');
    const alerts=db.collection('NOTIFICATIONS');
    const users=db.collection('USERS');
    const categoryId=(await db.collection('CATEGORIES').insertOne({name:'Street Lighting',active:true})).insertedId;
    async function user(name,role){
      const result=await users.insertOne({fullName:name,email:name+'@example.test',
        passwordHash:'disabled-demo-account',role,active:true});
      return result.insertedId;
    }
    const citizenId=await user('citizen','Citizen');
    const adminId=await user('reviewer','Administrator');

    // CREATE: save a new report and its initial history and notification.
    const createdAt=new Date();
    const report={reportNumber:'CRUD-001',citizenId,categoryId,title:'Streetlight is out',
      description:'The streetlight at the park gate is out.',
      location:{type:'Point',coordinates:[31.24,30.04]},photos:[],
      isEmergency:false,status:'Submitted',createdAt};
    const {insertedId:reportId}=await reports.insertOne({...report});
    await history.insertOne({reportId,changedBy:citizenId,oldStatus:null,newStatus:'Submitted',changedAt:createdAt});
    await alerts.insertOne({reportId,userId:adminId,message:'New report CRUD-001',read:false,createdAt});
    console.log('1 CREATE | CRUD-001 submitted');
    await assert.rejects(reports.insertOne({...report}),err=>err.code===11000);
    console.log('  Duplicate report number rejected.');

    // READ: use the report number and the identity of its owner.
    const filter={reportNumber:'CRUD-001',citizenId};
    const found=await reports.findOne(filter,{projection:{_id:0,title:1,status:1}});
    assert.equal(found.status,'Submitted');
    assert.equal(await reports.findOne({...filter,citizenId:new ObjectId()}),null);
    console.log('2 READ   |',found.title,'|',found.status);

    // UPDATE: the caller must be an active admin. Reject stale requests.
    async function startReview(actor){
      const reviewer=await users.findOne({_id:actor,role:'Administrator',active:true});
      if(!reviewer) throw Error('Not an active administrator');
      const changed=await reports.updateOne({_id:reportId,status:'Submitted'},{$set:{status:'Under Review'}});
      if(!changed.modifiedCount) return false;
      const changedAt=new Date();
      await history.insertOne({reportId,changedBy:actor,oldStatus:'Submitted',newStatus:'Under Review',changedAt});
      await alerts.insertOne({reportId,userId:citizenId,message:'CRUD-001 is under review',read:false,createdAt:changedAt});
      return true;
    }
    await assert.rejects(startReview(citizenId),/Not an active administrator/);
    assert.equal(await startReview(adminId),true);
    assert.equal(await startReview(adminId),false);
    assert.equal((await reports.findOne(filter)).status,'Under Review');
    assert.equal(await history.countDocuments({reportId}),2);
    assert.equal(await alerts.countDocuments({reportId}),2);
    console.log('3 UPDATE | Submitted -> Under Review | 2 history entries, 2 alerts');
    console.log('  Citizen review denied. Repeated review made no changes.');

    // DELETE: lab cleanup only. Never use this as a public report action.
    assert.equal((await alerts.deleteMany({reportId})).deletedCount,2);
    assert.equal((await history.deleteMany({reportId})).deletedCount,2);
    const deleted=await reports.deleteOne({_id:reportId,reportNumber:'CRUD-001'});
    assert.equal(deleted.deletedCount,1);
    assert.equal(await reports.findOne({_id:reportId}),null);
    assert.equal(await history.countDocuments({reportId}),0);
    assert.equal(await alerts.countDocuments({reportId}),0);
    console.log('4 DELETE | Removed 1 temporary report and its 4 related records.');
  }finally{
    await db.dropDatabase();
    const after=await snapshot();
    assert.deepEqual(after,before,'Project data changed during the test. Check for concurrent edits.');
    console.log('Scratch database removed. Unchanged project documents:',Object.values(after).reduce((s,c)=>s+c.count,0));
  }
}
demo().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>client.close());
