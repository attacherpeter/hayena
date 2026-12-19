'use strict';
const {MongoClient,ObjectId}=require('mongodb');
const assert=require('node:assert/strict');
const {setup,database,uri,definitions}=require('./schema.cjs');
const client=new MongoClient(uri,{serverSelectionTimeoutMS:4000});
async function verify(){
  const real=client.db(database);
  const collections=await real.listCollections().toArray();
  assert.deepEqual(collections.map(c=>c.name).sort(),Object.keys(definitions).sort());
  for(const c of collections){
    const expected=definitions[c.name];
    assert.deepEqual(c.options.validator,expected.validator);
    assert.equal(c.options.validationAction,'error');
    assert.equal(c.options.validationLevel,'strict');
    const all=await real.collection(c.name).indexes();
    for(const ix of expected.indexes){
      const actual=all.find(i=>i.name===ix.name);
      assert.deepEqual(Object.entries(actual.key),Object.entries(ix.key));
      assert.equal(!!actual.unique,!!ix.unique);
    }
    console.log(c.name,all.length,'indexes,',await real.collection(c.name).countDocuments(),'documents');
  }
  // Only this randomly named scratch database receives test writes.
  const temp=client.db('neighborhood_test_'+new ObjectId().toHexString());
  assert.equal((await temp.listCollections().toArray()).length,0);
  let count=0;
  try{
    await setup(temp);
    async function check(name,doc,code){
      const run=()=>temp.collection(name).insertOne({...doc});
      if(code) await assert.rejects(run(),e=>e.code===code);
      else assert.ok((await run()).acknowledged);
      count++;
    }
    const citizen=new ObjectId(),member=new ObjectId(),admin=new ObjectId(),team=new ObjectId();
    const cat=new ObjectId(),report=new ObjectId(),now=new Date();
    const user={fullName:'Sample User',email:'citizen@example.test',passwordHash:'test-only-placeholder',role:'Citizen',active:true};
    await check('USERS',{...user,_id:citizen});
    await check('USERS',user,11000);
    await check('USERS',{...user,role:'Other',email:'invalid@example.test'},121);
    await check('USERS',{...user,_id:member,email:'worker@example.test',role:'Maintenance Member'});
    await check('USERS',{...user,_id:admin,email:'admin@example.test',role:'Administrator'});
    await check('CATEGORIES',{_id:cat,name:'Lighting',active:true});
    await check('CATEGORIES',{name:' ',active:true},121);
    await check('TEAMS',{_id:team,name:'Repairs',memberIds:[member],active:true});
    await check('TEAMS',{name:'Duplicate',memberIds:[member,member],active:true},121);
    const rec={reportNumber:'TEST-001',citizenId:citizen,categoryId:cat,title:'Streetlight',description:'Light is out',
      location:{type:'Point',coordinates:[31.24,30.04]},isEmergency:false,status:'Submitted',createdAt:now};
    await check('REPORTS',{...rec,_id:report});
    await check('REPORTS',rec,11000);
    await check('REPORTS',{...rec,reportNumber:'TEST-002',status:'Assigned'},121);
    await check('REPORTS',{...rec,reportNumber:'TEST-003',teamId:team},121);
    await check('REPORTS',{...rec,reportNumber:'TEST-004',location:{type:'Point',coordinates:[30,95]}},121);
    await check('REPORTS',{...rec,reportNumber:'TEST-005',photos:Array(6).fill('photo')},121);
    const h={reportId:report,changedAt:now,changedBy:citizen,oldStatus:null,newStatus:'Submitted'};
    await check('STATUS_HISTORY',h);
    await check('STATUS_HISTORY',{...h,newStatus:'Resolved',note:'Wrong transition'},121);
    await check('STATUS_HISTORY',{...h,oldStatus:'Under Review',newStatus:'Rejected',changedBy:admin},121);
    const resolved={...h,changedBy:member,oldStatus:'In Progress',newStatus:'Resolved'};
    await check('STATUS_HISTORY',resolved,121);
    await check('STATUS_HISTORY',{...resolved,note:'Done',rating:6},121);
    await check('STATUS_HISTORY',{...h,rating:4},121);
    let last='Submitted';
    for(const [next,who,extra] of [['Under Review',admin],['Assigned',admin],['In Progress',member],
      ['Resolved',member,{note:'Replaced lamp',rating:4}],['In Progress',citizen],['Resolved',member,{proofPhotos:['repair.jpg']}],['Closed',null]]){
      const fields=next==='Assigned'?{teamId:team,priority:'Normal'}:{};
      const result=await temp.collection('REPORTS').updateOne({_id:report,status:last},{$set:{status:next,...fields}});
      assert.equal(result.modifiedCount,1);
      await check('STATUS_HISTORY',{...h,changedAt:new Date(now.getTime()+count*1000),oldStatus:last,newStatus:next,changedBy:who,...extra});
      last=next;
    }
    const msg={reportId:report,userId:citizen,message:'Updated',read:false,createdAt:now};
    await check('NOTIFICATIONS',msg);
    await check('NOTIFICATIONS',{...msg,read:'false'},121);
    const rows=await temp.collection('REPORTS').aggregate([{$lookup:{from:'STATUS_HISTORY',localField:'_id',foreignField:'reportId',as:'events'}}]).toArray();
    assert.equal(rows[0].events.length,8);
    console.log(count,'document checks passed plus 7 report updates and history lookup.');
  }finally{
    await temp.dropDatabase();
    console.log('Temporary test database removed.');
  }
}
verify().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>client.close());
