const {MongoClient}=require('mongodb')
const {uri,database,definitions}=require('./schema.cjs')
async function init(){
 const c=new MongoClient(uri)
 try{
   for(const name of Object.keys(definitions))if(await c.db(database).collection(name).findOne({},{projection:{_id:1}}))return
   require('node:child_process').execFileSync(process.execPath,['seed.cjs'],{stdio:'inherit'})
 }finally{await c.close()}
}
init().catch(e=>{console.error(e.message);process.exitCode=1})
