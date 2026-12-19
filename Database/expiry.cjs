'use strict';
// Call from a trusted server job. No system task is installed by this module.
const {reportsService}=require('./transactions.cjs');
async function closeDue(client,dbName='neighborhood_issues'){
  const db=client.db(dbName), service=reportsService(client,dbName);
  const result={closed:0,skipped:0};
  const cursor=db.collection('REPORTS').find({status:'Resolved'},{projection:{_id:1}});
  for await(const row of cursor){
    try{await service.closeExpired(row._id);result.closed++}
    catch(e){
      if(!['TOO_EARLY','STATUS_CONFLICT'].includes(e.code))throw e;
      result.skipped++;
    }
  }
  return result;
}
module.exports={closeDue};
