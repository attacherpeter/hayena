'use strict';
const {MongoClient,ObjectId}=require('mongodb');
const assert=require('node:assert/strict');
const {uri,setup}=require('./schema.cjs');
const {reportsService}=require('./transactions.cjs');
const client=new MongoClient(uri,{serverSelectionTimeoutMS:6000});
async function lab(){
  const name='tx_test_'+new ObjectId().toHexString(),db=client.db(name);
  assert.equal((await db.listCollections().toArray()).length,0);
  const svc=reportsService(client,name);
  const users=db.collection('USERS'),reports=db.collection('REPORTS');
  const history=db.collection('STATUS_HISTORY'),alerts=db.collection('NOTIFICATIONS');
  const denied=(p,code)=>assert.rejects(p,e=>e.code===code);
  try{
    await setup(db);
    async function person(n,role){
      return (await users.insertOne({fullName:n,email:n+'@example.test',role,active:true,passwordHash:'disabled-test-only'})).insertedId;
    }
    const owner=await person('owner','Citizen'),other=await person('other','Citizen');
    const admin=await person('admin','Administrator');
    const worker=await person('worker','Maintenance Member'),outside=await person('outside','Maintenance Member');
    const team=(await db.collection('TEAMS').insertOne({name:'Lighting',active:true,memberIds:[worker]})).insertedId;
    const categoryId=(await db.collection('CATEGORIES').insertOne({name:'Lighting',active:true})).insertedId;
    const form={title:'Park light',description:'Light near gate is out',categoryId,location:{type:'Point',coordinates:[31,30]}};
    const {reportId:r}=await svc.submit(owner,form);
    async function expect(status,h,n){
      const report=await reports.findOne({_id:r});
      const events=await history.find({reportId:r}).sort({changedAt:1}).toArray();
      assert.equal(report.status,status);
      assert.equal(events.length,h);
      assert.equal(events.at(-1).newStatus,status);
      assert.equal(await alerts.countDocuments({reportId:r}),n);
      console.log(status,'| history:',h,'| alerts:',n);
    }
    await expect('Submitted',1,1);
    await denied(svc.review(owner,r),'FORBIDDEN');
    // Force a real database failure on the third write (NOTIFICATIONS).
    await alerts.createIndex({reportId:1},{unique:true,name:'only_in_scratch'});
    await denied(svc.review(admin,r),11000);
    await expect('Submitted',1,1);
    await alerts.dropIndex('only_in_scratch');
    console.log('PASS rollback: duplicate key on final write undid report and history changes');
    const race=await Promise.allSettled([svc.review(admin,r),svc.review(admin,r)]);
    assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(race.find(x=>x.status==='rejected').reason.code,'STATUS_CONFLICT');
    await expect('Under Review',2,2);
    console.log('PASS concurrent review: only one commit');
    await denied(svc.assign(admin,r,team,'Invalid'),'INVALID_PRIORITY');
    await denied(svc.reject(admin,r,''),'INVALID_NOTE');
    await svc.assign(admin,r,team,'High');
    await expect('Assigned',3,4);
    await denied(svc.start(outside,r),'FORBIDDEN');
    await svc.start(worker,r);
    await expect('In Progress',4,5);
    await denied(svc.resolve(worker,r,{}),'EVIDENCE_REQUIRED');
    await svc.resolve(worker,r,{note:'Lamp replaced'});
    await expect('Resolved',5,6);
    await denied(svc.closeExpired(r),'TOO_EARLY');
    await denied(svc.rate(other,r,3),'FORBIDDEN');
    await denied(svc.rate(owner,r,6),'INVALID_RATING');
    await svc.rate(owner,r,4);
    await denied(svc.rate(owner,r,5),'ALREADY_RATED');
    await denied(svc.reopen(other,r),'FORBIDDEN');
    await svc.reopen(owner,r,'Flickering again');
    await expect('In Progress',6,8);
    await svc.resolve(worker,r,{proofPhotos:['after.jpg']});
    await expect('Resolved',7,9);
    await svc.rate(owner,r,5);
    assert.equal(await history.countDocuments({reportId:r,rating:{$exists:true}}),2);
    // Age only this fixture. Keep all event times ordered.
    for(const collection of [reports,history,alerts]){
      const field=collection===history?'changedAt':'createdAt';
      await collection.updateMany({},[{$set:{[field]:{$subtract:['$'+field,8*86400000]}}}]);
    }
    await denied(svc.reopen(owner,r),'WINDOW_EXPIRED');
    assert.deepEqual(await require('./expiry.cjs').closeDue(client,name),{closed:1,skipped:0});
    await expect('Closed',8,10);
    assert.equal((await history.findOne({reportId:r,newStatus:'Closed'})).changedBy,null);
    await denied(svc.closeExpired(r),'STATUS_CONFLICT');
    const second=(await svc.submit(owner,form)).reportId;
    await svc.review(admin,second);
    await svc.reject(admin,second,'Duplicate');
    assert.equal((await reports.findOne({_id:second})).status,'Rejected');
    assert.equal((await history.findOne({reportId:second,newStatus:'Rejected'})).note,'Duplicate');
    await denied(svc.assign(admin,second,team,'High'),'STATUS_CONFLICT');
    console.log('PASS transitions, roles, rejection, evidence, ratings, reopening and expiry');
  }finally{await db.dropDatabase();console.log('Scratch database removed')}
}
lab().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>client.close());

