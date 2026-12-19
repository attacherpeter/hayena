'use strict';
const { MongoClient } = require('mongodb');
const assert = require('node:assert/strict');
const uri = 'mongodb://127.0.0.1:27018/neighborhood_issues?replicaSet=hoodRS';
const database = 'neighborhood_issues';
const id = {bsonType:'objectId'};
const bool = {bsonType:'bool'};
const date = {bsonType:'date'};
const text = {bsonType:'string',pattern:'\\S'};
const photos = {bsonType:'array',items:text,maxItems:5};
const assigned = ['Assigned','In Progress','Resolved','Closed'];
const unassigned = ['Submitted','Under Review','Rejected'];
const states = [...unassigned,...assigned];
const schema = (properties, optional=[]) => ({
  bsonType:'object',additionalProperties:false,properties:{_id:id,...properties},
  required:['_id',...Object.keys(properties).filter(k=>!optional.includes(k))]
});
const index = (name,key,unique=false)=>({name,key,...(unique?{unique:true}:{})});
const definitions = {
  USERS: {
    validator:{$jsonSchema:schema({
      fullName:text,email:{bsonType:'string',pattern:'^[^\\s@A-Z]+@[^\\s@A-Z]+\\.[^\\s@A-Z]+$'},
      phone:text,passwordHash:text,role:{enum:['Citizen','Administrator','Maintenance Member']},active:bool
    },['phone'])},
    indexes:[index('unique_email',{email:1},true),index('active_roles',{role:1,active:1})]
  },
  CATEGORIES: {
    validator:{$jsonSchema:schema({name:text,active:bool})},
    indexes:[index('category_list',{active:1,name:1})]
  },
  TEAMS: {
    validator:{$jsonSchema:schema({
      name:text,memberIds:{bsonType:'array',items:id,uniqueItems:true},active:bool
    })},
    indexes:[index('teams_by_member',{memberIds:1,active:1})]
  },
  REPORTS: {
    validator:{$and:[
      {$jsonSchema:schema({
        reportNumber:text,citizenId:id,categoryId:id,teamId:id,title:text,description:text,
        location:{bsonType:'object',additionalProperties:false,required:['type','coordinates'],
          properties:{type:{enum:['Point']},coordinates:{bsonType:'array',minItems:2,maxItems:2,
            items:[{bsonType:'number',minimum:-180,maximum:180},{bsonType:'number',minimum:-90,maximum:90}]}}},
        photos,isEmergency:bool,priority:{enum:['Low','Normal','High','Urgent']},
        status:{enum:states},createdAt:date
      },['teamId','priority','photos'])},
      {$or:[
        {status:{$in:unassigned},teamId:{$exists:false},priority:{$exists:false}},
        {status:{$in:assigned},teamId:{$exists:true},priority:{$exists:true}}
      ]}
    ]},
    indexes:[
      index('unique_report_number',{reportNumber:1},true),
      index('my_reports',{citizenId:1,createdAt:-1}),
      index('review_queue',{status:1,isEmergency:-1,createdAt:1}),
      index('team_tasks',{teamId:1,status:1,createdAt:-1}),
      index('category_dashboard',{categoryId:1,createdAt:-1}),
      index('report_map',{location:'2dsphere'})
    ]
  },
  STATUS_HISTORY: {
    validator:{$and:[
      {$jsonSchema:schema({
        reportId:id,changedBy:{bsonType:['objectId','null']},changedAt:date,
        oldStatus:{enum:[null,...states]},newStatus:{enum:states},note:text,
        proofPhotos:photos,rating:{bsonType:['int','long'],minimum:1,maximum:5}
      },['note','proofPhotos','rating'])},
      {$or:[
        {oldStatus:null,newStatus:'Submitted'},
        {oldStatus:'Submitted',newStatus:'Under Review'},
        {oldStatus:'Under Review',newStatus:'Rejected',note:{$exists:true}},
        {oldStatus:'Under Review',newStatus:'Assigned'},
        {oldStatus:'Assigned',newStatus:'In Progress'},
        {oldStatus:'In Progress',newStatus:'Resolved',$or:[{note:{$exists:true}},{'proofPhotos.0':{$exists:true}}]},
        {oldStatus:'Resolved',newStatus:{$in:['In Progress','Closed']}}
      ]},
      {$or:[{newStatus:'Closed',changedBy:null},{newStatus:{$ne:'Closed'},changedBy:{$type:'objectId'}}]},
      {$or:[{newStatus:'Resolved'},{rating:{$exists:false},'proofPhotos.0':{$exists:false}}]}
    ]},
    indexes:[index('report_timeline',{reportId:1,changedAt:1,_id:1}),index('actor_history',{changedBy:1,changedAt:-1})]
  },
  NOTIFICATIONS: {
    validator:{$jsonSchema:schema({userId:id,reportId:id,message:text,read:bool,createdAt:date})},
    indexes:[index('user_inbox',{userId:1,createdAt:-1}),index('unread_inbox',{userId:1,read:1,createdAt:-1})]
  }
};

async function setup(db, names=Object.keys(definitions)) {
  for(const name of names){
    const {validator,indexes}=definitions[name];
    const existing=await db.listCollections({name}).next();
    if(existing){
      assert.deepStrictEqual(existing.options.validator,validator,name+' has a different validator. Review before migrating.');
      assert.equal(existing.options.validationLevel??'strict','strict');
      assert.equal(existing.options.validationAction??'error','error');
    } else {
      await db.createCollection(name,{validator,validationLevel:'strict',validationAction:'error'});
    }
    await db.collection(name).createIndexes(indexes);
    console.log(name,existing?'checked':'created');
  }
}
if(require.main===module){
  const client=new MongoClient(uri,{serverSelectionTimeoutMS:4000});
  setup(client.db(database)).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>client.close());
}
module.exports={setup,uri,database,definitions};

