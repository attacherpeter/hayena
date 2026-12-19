'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {MongoClient}=require('mongodb');
const {uri,database}=require('./schema.cjs');
const client=new MongoClient(uri,{serverSelectionTimeoutMS:8000});
async function run(){
  const db=client.db(database);
  const results={};
  for(const file of fs.readdirSync(path.join(__dirname,'queries')).filter(f=>f.endsWith('.json')).sort()){
    const collection=file.split('-')[1];
    const pipeline=require('./queries/'+file);
    if(pipeline.some(s=>'$out' in s || '$merge' in s)) throw Error('Read-only examples only');
    results[file]=await db.collection(collection).aggregate(pipeline).toArray();
  }
  console.log(JSON.stringify(results,null,2));
}
run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>client.close());
