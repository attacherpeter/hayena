'use strict';
const {MongoClient}=require('mongodb');
const {uri,database}=require('./schema.cjs');
const {reportsService}=require('./transactions.cjs');
const client=new MongoClient(uri,{serverSelectionTimeoutMS:6000});
async function demo(){
  const db=client.db(database);
  const hello=await db.admin().command({hello:1});
  if(!hello.isWritablePrimary||hello.setName!=='hoodRS') throw Error('Start the local replica set first.');
  const counts={};
  for(const name of Object.keys(require('./schema.cjs').definitions)){
    counts[name]=await db.collection(name).countDocuments();
  }
  console.log('Connected',hello.setName,database,counts);
  const [row]=await db.collection('REPORTS').aggregate(require('./queries/01-REPORTS-detail.json')).toArray();
  if(row)console.log(row.reportNumber,row.owner,row.team,row.history.map(h=>h.newStatus).join(' -> '));
  const api=reportsService(client,database);
  console.log('Available operations:',Object.keys(api).join(', '));
}
demo().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>client.close());
