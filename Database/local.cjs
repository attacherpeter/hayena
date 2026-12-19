'use strict';
const {MongoClient}=require('mongodb');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net');
const home=path.join(os.homedir(),'Documents','Codex','MongoDB-Local');
const data=path.resolve(process.env.HOOD_DATA||path.join(home,'rs-data'));
const exe=path.join(home,'server','bin','mongod.exe');
const bin=process.env.MONGOD_BIN||(fs.existsSync(exe)?exe:'mongod');
const log=path.join(data,'mongod.log');
const port=27018,host='127.0.0.1',rs='hoodRS';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function listening(){
  return new Promise(resolve=>{
    const socket=net.connect(port,host);
    socket.once('connect',()=>{socket.destroy();resolve(true)});
    socket.once('error',()=>resolve(false));
    socket.setTimeout(1200,()=>{socket.destroy();resolve(true)});
  });
}
async function run(){
  const stop=process.argv[2]==='stop';
  if(!await listening()){
    if(stop)return console.log('Already offline');
    fs.mkdirSync(data,{recursive:true});
    const marker=path.join(data,'hood-rs.local');
    if(!fs.existsSync(marker)){
      if(fs.readdirSync(data).length)throw Error('Choose an empty HOOD_DATA directory.');
      fs.writeFileSync(marker,rs,{flag:'wx'});
    }
    const child=spawn(bin,['--dbpath',data,'--bind_ip',host,'--port',String(port),'--replSet',rs,
      '--oplogSize','128','--logpath',log,'--logappend'],{stdio:'ignore',windowsHide:true,detached:true});
    await new Promise((ok,bad)=>{child.once('spawn',ok);child.once('error',bad)});
    child.unref();
    for(let i=0;i<120&&!await listening();i++){
      if(child.exitCode!==null)throw Error('Startup failed. See '+log);
      await delay(250);
    }
  }
  const c=new MongoClient('mongodb://127.0.0.1:27018/?directConnection=true',{serverSelectionTimeoutMS:6000});
  try{
    const admin=c.db('admin');
    const {parsed}=await admin.command({getCmdLineOpts:1});
    if(path.resolve(parsed.storage?.dbPath||'.')!==data||parsed.replication?.replSet!==rs||
       !fs.existsSync(path.join(data,'hood-rs.local')))throw Error('Port in use by a different instance. No changes made.');
    if(stop){
      try{await admin.command({shutdown:1})}catch(e){if(e.name!=='MongoNetworkError')throw e}
      for(let i=0;i<100&&await listening();i++)await delay(200);
      if(await listening())throw Error('Shutdown not finished');
      return console.log('Stopped hoodRS');
    }
    const hello=await admin.command({hello:1});
    if(!hello.setName){
      await admin.command({replSetInitiate:{_id:rs,members:[{_id:0,host:host+':'+port}]}});
    }
    for(let i=0;i<100;i++){
      const h=await admin.command({hello:1});
      if(h.setName===rs&&h.isWritablePrimary)return console.log('PRIMARY',require('./schema.cjs').uri);
      await delay(300);
    }
    throw Error('Primary unavailable. See '+log);
  }finally{await c.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
