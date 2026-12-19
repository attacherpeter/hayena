import {PhotoPicker,AlertText,RefNumber} from './Interface'
import React,{useEffect,useRef,useState} from 'react'
import {Bell,Plus,Files,Clock3,CheckCircle2,MapPin,LocateFixed,ArrowRight,ArrowLeft,RefreshCw,Inbox} from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './citizen.css'
import {TaskList,Repair} from './Maintenance.jsx'
import {AdminList,AdminActions,teamLabel} from './Admin.jsx'
import image from './neighborhood.png'
import {token} from './Auth'

const names=['Street Lighting','Water Supply','Drainage','Waste Collection','Roads']
const states={'Submitted':'تم الاستلام','Under Review':'قيد المراجعة',Assigned:'تم إسناده لفريق','In Progress':'جاري الإصلاح',Resolved:'تم الإصلاح',Closed:'مغلق',Rejected:'مرفوض'}
const done=r=>['Resolved','Closed'].includes(r.status)
const active=r=>!done(r)&&r.status!=='Rejected'
const link=id=>'#report/'+id
export default function Citizen({user,page,t,en,signOut,categories}){
 const worker=user.role==='Maintenance Member'
 const admin=user.role==='Administrator'
 const [view,id]=page.split('/'),list=['track','dashboard','admin','maintenance'].includes(view)||((admin||worker)&&view==='new')
 const [data,set]=useState(),[error,fail]=useState(''),[busy,wait]=useState(false)
 const [q,search]=useState(''),[filter,pick]=useState(''),[score,rate]=useState('')
 const Back=en?ArrowLeft:ArrowRight
 const status=s=>en?s:states[s]||s
 const date=d=>new Date(d).toLocaleString(en?'en-GB':'ar-EG',{dateStyle:'medium',timeStyle:'short'})
 const category=name=>categories[names.indexOf(name)]?.[1]||name
 const key=token()
 async function api(url,body,method=body?'POST':'GET'){
   const form=body instanceof FormData
   const res=await fetch('/api/'+url,{method,headers:{Authorization:'Bearer '+key,...(form?{}:{'Content-Type':'application/json'})},body:form?await compactPhotos(body):JSON.stringify(body)})
   if(res.status===401&&key===token())signOut()
   if(!res.ok){
     if((url==='reports'||url.endsWith('/resolve'))&&res.status===400){
       const result=await res.json()
       if(result.fields?.includes('proofPhotos'))throw 'proofPhotos';if(result.fields)throw result
     }
     throw res.status
   }
   return (await res.json()).data
 }
 async function run(fn){
   fail('');wait(true)
   try{await fn()}catch(e){
     fail(({proofPhotos:t('راجع صور الإصلاح. استخدم JPEG أو PNG حتى ٥ ميجا للصورة.','Check repair photos. Use JPEG or PNG up to 5 MB each.'),400:admin?t('راجع البيانات المطلوبة.','Check the required fields.'):t('راجع البيانات ونوع الصور وحجمها.','Check fields, file type and size.'),404:t('البلاغ غير متاح لحسابك.','Report unavailable for this account.'),409:admin?t('اتغيرت حالة البلاغ أو الفريق. حدّث الصفحة.','Report or team changed. Refresh this page.'):t('الحالة اتغيّرت أو انتهت المهلة. حدّث الصفحة.','Status changed or time expired. Refresh the page.'),503:t('الخدمة غير متاحة مؤقتًا.','Service temporarily unavailable.')})[e]||t('تعذر الاتصال بالخادم. حاول تاني.','Cannot reach the server. Try again.'))
   }finally{wait(false)}
 }
 async function load(){
   if(worker&&list){const [alerts,queue]=await Promise.all([api('notifications'),api('reports/team-tasks?history=true')]);return set({alerts,queue})}
   if(admin&&list){const [alerts,queue]=await Promise.all([api('notifications'),api('reports')]);return set({alerts,queue})}
   if(view==='new')return set({cats:await api('categories')})
   if(view==='report'){const result=await api('reports/'+id);if(admin&&result.report.status==='Under Review')result.teams=await api('teams');return set(result)}
   const [alerts,rows]=await Promise.all([api('notifications'),list?api('reports/mine'):[]])
   set({alerts,rows})
 }
 const denied=(!admin&&view==='admin')||(!worker&&view==='maintenance')
 useEffect(()=>{if(!denied)run(load)},[])
 if(denied)return <main className="wrap citizen">{t('الحساب ده مش مسموح له يدخل الصفحة دي.','Access denied.')} <a href='#dashboard'>{t('رجوع','Back')}</a></main>
 const {rows=[],alerts=[],report:r,history:h=[]}=data||{},last=h.at(-1)
 const unread=alerts.filter(n=>!n.read).length
 const tiles=[[Files,t('كل البلاغات','All reports'),rows,''],[Clock3,t('قيد المتابعة','Ongoing'),rows.filter(active),'active'],[CheckCircle2,t('اتحلّت','Resolved'),rows.filter(done),'done']]
 const results=rows.filter(r=>(!filter||(filter==='active'?active(r):filter==='done'?done(r):r.status===filter))&&(r.title+' '+r.reportNumber).toLowerCase().includes(q.trim().toLowerCase()))
 const update=(action,body)=>run(async()=>{await api('reports/'+id+'/'+action,body);await load()})
 return <main className={'wrap citizen '+(list?'':'slim')}>
 <div className="lineup workspaceBar">
 {list?<span className="eyebrow"><i/>{worker?t('لوحة الصيانة','Maintenance dashboard'):admin?t('لوحة الإدارة','Admin dashboard'):t('لوحة المواطن','Citizen dashboard')}</span>:<a href={worker?'#maintenance':admin?'#admin':'#dashboard'}><Back size={18}/>{worker?t('مهام الفريق','Team tasks'):admin?t('كل البلاغات','All reports'):t('بلاغاتي','My reports')}</a>}
 <div className="inline">{view!=='new'&&<button disabled={busy} aria-label={t('تحديث','Refresh')} onClick={()=>run(load)}><RefreshCw size={18}/></button>}
 {list&&admin&&<a className="adminLink" href="#directory">{t('إدارة الحي','Manage')}</a>}{list&&<a href="#notifications"><Bell size={19}/>{t('الإشعارات','Inbox')} <b className="tag">{unread}</b></a>}</div></div>
 {admin&&list&&data&&<AdminList {...{user,t,en,status,date,category,states}} {...data.queue}/>}
 {worker&&list&&data&&<TaskList {...{user,t,en,status,date,category}} {...data.queue}/>}
 {list&&!admin&&!worker&&<><div className="welcome lineup"><div><h1>{t('أهلًا، ','Welcome, ')}<bdi title={user.fullName}>{user.fullName.split(' ')[0]}</bdi></h1>
 <p>{t('تابع بلاغاتك واعرف آخر تحديث لكل مشكلة في حيّك.','Track your reports and see what changed in your neighborhood.')}</p>
 <a href="#new" className="primary"><Plus size={20}/>{t('بلّغ عن مشكلة','Report an issue')}</a></div><img src={image} alt=""/></div>
 {data&&<><div className="stats">{tiles.map(([Icon,label,arr,f])=><button key={label} aria-pressed={filter===f} onClick={()=>pick(f)}><Icon/><span>{label}</span><strong>{arr.length}</strong></button>)}</div>
 <div className="lineup filters"><h2>{t('بلاغاتي','My reports')}</h2><input type="search" autoFocus={view==='track'} aria-label={t('بحث','Search')} placeholder={t('ابحث برقم البلاغ أو العنوان','Search by reference or title')} value={q} onChange={e=>search(e.target.value)}/>
 <select aria-label={t('الحالة','Status')} value={filter} onChange={e=>pick(e.target.value)}>{tiles.map(([,label,,f])=><option key={label} value={f}>{label}</option>)}{Object.keys(states).map(s=><option key={s} value={s}>{status(s)}</option>)}</select></div>
 {results.map(r=><a key={r._id} className="panel reportRow" href={link(r._id)}><bdi>{r.title}</bdi><span className="tag" data-status={r.status}>{status(r.status)}</span><small dir="ltr">{r.reportNumber}</small><small>{date(r.createdAt)}</small></a>)}
 {!results.length&&<div className="panel empty"><Inbox size={34}/><h3>{rows.length?t('مفيش بلاغ مطابق','No matching reports'):t('لسه مفيش بلاغات','No reports yet')}</h3>{rows.length?<button onClick={()=>{search('');pick('')}}>{t('عرض الكل','Show all')}</button>:<a href="#new">{t('قدّم أول بلاغ','Create your first report')}</a>}</div>}</>}</>}
 {view==='notifications'&&data&&<><h1>{t('الإشعارات','Notifications')}</h1>{!alerts.length&&<p>{t('هتلاقي هنا أي تغيير في حالة بلاغاتك.','Updates to your reports will appear here.')}</p>}
 {alerts.map(n=><button disabled={busy} className="panel notice" data-unread={!n.read} key={n._id} onClick={()=>run(async()=>{if(!n.read)await api('notifications/'+n._id+'/read',undefined,'PATCH');location.hash=link(n.reportId)})}><AlertText {...{t,status,en}} time={date(n.createdAt)} message={n.message}/>{!n.read&&<b className="newBadge">{t('جديد','New')}</b>}</button>)}</>}
 {data?.cats&&<NewReport {...{t,category,busy,run,api,id}} cats={data.cats}/>}
 {r&&<><h1 dir="auto">{r.title}</h1><div className="panel reportInfo"><div className="lineup"><b>{category(r.categoryId?.name)} {r.isEmergency&&t('• عاجل','• Urgent')}</b><span className="tag" data-status={r.status}>{status(r.status)}</span></div>
 <RefNumber value={r.reportNumber} t={t}/><p className="desc" dir="auto">{r.description}</p>
 <div className="inline"><MapPin size={17}/><bdi dir="ltr">{[...r.location.coordinates].reverse().join(', ')}</bdi></div>
 {r.teamId&&<p>{t('الفريق المسؤول','Assigned team')} · {teamLabel(r.teamId.name,en)}</p>}
 <Photos files={r.photos} id={id} t={t}/></div>
 {worker&&<Repair key={r.status} {...{r,t,en,update,busy,last}}/>}
 {admin&&<AdminActions {...{r,t,en,update,busy}} teams={data.teams} author={data.author}/>}
 <div className="panel history"><h2>{t('سجل البلاغ','Timeline')}</h2>{h.map(e=><div className="event" key={e._id}><b>{e.oldStatus==='Resolved'&&e.newStatus==='In Progress'?t('أُعيد فتح البلاغ','Reopened'):status(e.newStatus)}</b><small>{date(e.changedAt)}</small>{e.note&&<div className="eventNote" dir="auto">{e.note}</div>}{e.rating&&<p>{admin||worker?t('تقييم المواطن','Citizen rating'):t('تقييمك','Your rating')} <bdi>{e.rating}/5</bdi></p>}<Photos files={e.proofPhotos} id={id} t={t}/></div>)}</div>
 {r.status==='Resolved'&&last&&<p className="deadline">{t('آخر موعد لإعادة الفتح والتقييم','Reopening and rating deadline')} · {date(Date.parse(last.changedAt)+168*3600000)}</p>}
 {!admin&&!worker&&r.status==='Resolved'&&last&&Date.now()-Date.parse(last.changedAt)<168*3600000&&<div className="panel">
 {!last.rating&&<div className="inline rating"><select aria-label={t('التقييم','Rating')} value={score} onChange={e=>rate(e.target.value)}><option value="">{t('قيّم الإصلاح','Rate the repair')}</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{'★'.repeat(n)}</option>)}</select><button className="dark" disabled={busy||!score} onClick={()=>update('rate',{rating:+score})}>{t('إرسال','Rate')}</button></div>}
 <details><summary>{t('المشكلة لسه موجودة؟','Still an issue?')}</summary><form onSubmit={e=>{e.preventDefault();update('reopen',{note:e.target.note.value.trim()||undefined})}}><textarea name="note" maxLength={450} placeholder={t('ملاحظة اختيارية','Optional note')}/><button disabled={busy} className="primary">{t('إعادة فتح البلاغ','Reopen report')}</button></form></details></div>}</>}
 {busy&&<p role="status">{t('لحظة واحدة…','Please wait…')}</p>}
 {error&&<p className={worker?'repairError':''} role="alert">{error} {!data&&<button onClick={()=>run(load)}>{t('حاول تاني','Retry')}</button>}</p>}
 </main>
}
function Photos({files,id,t}){
 const [urls,set]=useState([])
 useEffect(()=>{
   let alive=true,created=[]
   Promise.all((files||[]).map(async f=>{
     const res=await fetch('/api/reports/'+id+'/photo/'+encodeURIComponent(f),{headers:{Authorization:'Bearer '+token()}})
     if(!res.ok)return null
     const blob=await res.blob()
     if(alive)created.push(URL.createObjectURL(blob))
   })).then(()=>alive&&set(created)).catch(()=>{})
   return ()=>{alive=false;created.forEach(u=>URL.revokeObjectURL(u))}
 },[files,id])
 return <div className="previews">{urls.map(u=><a key={u} href={u} target="_blank" rel="noopener"><img src={u} alt={t('صورة البلاغ','Report photo')}/></a>)}</div>
}

function NewReport({cats,id,t,category,api,run,busy}){
 const [errors,mark]=useState([]),[options,refresh]=useState(cats)
 const messages={
  title:t('اكتب عنوانًا حتى ١٢٠ حرف.','Enter a title up to 120 characters.'),
  description:t('اكتب وصفًا حتى ١٥٠٠ حرف.','Enter a description up to 1500 characters.'),
  categoryId:t('اختار نوع متاح من القائمة.','Choose an active category.'),
  latitude:t('اكتب خط العرض بين ‎-90 و90.','Enter latitude from -90 to 90.'),
  longitude:t('اكتب خط الطول بين ‎-180 و180.','Enter longitude from -180 to 180.'),
  photos:t('اختار حتى ٥ صور JPEG أو PNG، ٥ ميجا لكل صورة.','Select up to five JPEG or PNG images of 5 MB each.'),
  isEmergency:t('راجع اختيار الاستعجال','Check emergency flag')
 }
 const issue=k=>errors.includes(k)&&<small role="alert" className="fieldError">{messages[k]}</small>
 const clear=k=>mark(list=>list.filter(x=>x!==k))
 const [point,move]=useState(['','']),[visible,show]=useState(false),[msg,say]=useState(''),[pics,setPics]=useState([])
 const box=useRef(),map=useRef(),marker=useRef()
 function pin(y,x){clear('latitude');clear('longitude');move([y.toFixed(6),x.toFixed(6)]);say('')}
 useEffect(()=>{
   if(!visible)return
   const m=map.current=L.map(box.current).setView([30.044,31.235],13)
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(m)
   m.on('click',e=>pin(e.latlng.lat,e.latlng.lng))
   return ()=>m.remove()
 },[visible])
 useEffect(()=>{
   if(!map.current)return
   marker.current?.remove()
   if(point.every((x,i)=>x!==''&&Math.abs(+x)<=(i?180:90))){
     map.current.panTo(point.map(Number))
     marker.current=L.circleMarker(point.map(Number),{color:'#fff',fillColor:'#cf401c',fillOpacity:1,radius:10}).addTo(map.current)
   }
 },[point,visible])
 useEffect(()=>()=>pics.forEach(x=>URL.revokeObjectURL(x)),[pics])
 function locate(){
   const denied=()=>say(t('الموقع غير متاح. استخدم الخريطة أو الإحداثيات.','Location unavailable. Choose a point or enter coordinates.'))
   if(!navigator.geolocation)return denied()
   say(t('بنحدّد موقعك…','Locating…'))
   navigator.geolocation.getCurrentPosition(p=>pin(p.coords.latitude,p.coords.longitude),denied,{timeout:10000})
 }
 function files(e){
   const a=[...e.target.files]
   if(a.length>5||a.some(f=>!['image/png','image/jpeg'].includes(f.type)||f.size>5242880)){
     e.target.value='';setPics([]);mark(list=>[...list,'photos'])
   }else{clear('photos');say('');setPics(a.map(f=>URL.createObjectURL(f)))}
 }
 function submit(e){
   e.preventDefault()
   const form=new FormData(e.currentTarget)
   if(!pics.length)form.delete('photos')
   const node=e.currentTarget
   const invalid=['categoryId','title','description','latitude','longitude'].filter(k=>!String(form.get(k)).trim()||!node.elements[k].validity.valid)
   if(errors.includes('photos'))invalid.push('photos')
   mark(invalid)
   if(invalid.length)return node.elements[invalid[0]].focus()
   run(async()=>{
     try{const result=await api('reports',form);location.replace(link(result.reportId))}
     catch(err){if(!err.fields)throw err;mark(err.fields);if(err.fields.includes('categoryId'))refresh(await api('categories'));node.elements[err.fields[0]]?.focus()}
   })
 }
 return <><h1>{t('بلّغ عن مشكلة','Report an issue')}</h1>
 <form noValidate onChange={e=>{if(e.target.name!=='photos')clear(e.target.name)}} onSubmit={submit} className="panel editor newIssue">
 <label>{t('نوع المشكلة','Category')}<select required name="categoryId" defaultValue={cats.find(c=>c.name===names[id])?._id||''}><option value="">{t('اختار النوع','Choose a category')}</option>{options.map(c=><option key={c._id} value={c._id}>{category(c.name)}</option>)}</select>{issue('categoryId')}</label>
 <label>{t('عنوان البلاغ','Title')}<input dir="auto" name="title" maxLength={120} required placeholder={t('مثلاً، عمود إنارة مش شغّال','For example, broken streetlight')}/>{issue('title')}</label>
 <label>{t('وصف المشكلة وأقرب علامة مميزة','Description and nearest landmark')}<textarea dir="auto" name="description" rows={3} maxLength={1500} required/>{issue('description')}</label>
 <div className="lineup locate"><h3>{t('مكان المشكلة','Issue location')}</h3><button type="button" onClick={locate}><LocateFixed size={18}/>{t('استخدم موقعي','Use my location')}</button></div>
 {visible?<><small>{t('اضغط على مكان المشكلة في الخريطة.','Click the issue location on the map.')}</small><div className="map" ref={box} dir="ltr"/></>:<button type="button" className="border" onClick={()=>show(true)}><MapPin size={18}/>{t('اختار من الخريطة','Pick on map')}</button>}
 <div className="inline">{['latitude','longitude'].map((k,i)=><label key={k}>{i?t('خط الطول','Longitude'):t('خط العرض','Latitude')}<input dir="ltr" type="number" name={k} step="any" min={i?-180:-90} max={i?180:90} required value={point[i]} onChange={e=>move(point.map((v,j)=>j===i?e.target.value:v))}/>{issue(k)}</label>)}</div>
 <label htmlFor="photos">{t('صور اختيارية · حتى ٥ صور، ٥ ميجا لكل صورة','Optional photos · up to 5, 5 MB each')}</label><PhotoPicker t={t} name="photos" change={files} photos={pics}/>{issue('photos')}{errors.includes('photos')&&<button type="button" onClick={()=>{document.querySelector('.newIssue [name=photos]').value='';clear('photos');setPics([])}}>{t('متابعة بدون صور','Continue without photos')}</button>}
 {!!pics.length&&<div className="previews">{pics.map(p=><img key={p} src={p} alt=""/>)}</div>}
 <label className="check"><input type="checkbox" name="isEmergency" value="true"/>{t('المشكلة عاجلة','Urgent issue')}{issue('isEmergency')}</label><small>{t('العلامة دي بتبرز البلاغ في قائمة المراجعة.','This flag highlights the report in the review queue.')}</small>
 {msg&&<div role="status">{msg}</div>}<small>{t('نسخة تجريبية. البلاغ مش هيوصل للحي أو الطوارئ.','Demo only. No authorities or emergency services are contacted.')}</small>
 <button className="primary" disabled={busy}>{t('إرسال البلاغ','Submit report')}</button></form></>
}




async function compactPhotos(form){
 const result=new FormData()
 for(const [key,value] of form){
  if(!(value instanceof File)||value.size<=760000){result.append(key,value);continue}
  const bitmap=await createImageBitmap(value)
  try{
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
   let scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height))
   for(;;scale*=.76){
    canvas.width=Math.max(1,Math.floor(bitmap.width*scale))
    canvas.height=Math.max(1,Math.floor(bitmap.height*scale))
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const blob=await new Promise(done=>canvas.toBlob(done,'image/jpeg',.85))
    if(!blob)throw Error('Image conversion failed')
    if(blob.size<=760000){result.append(key,blob,'photo.jpg');break}
   }
  }finally{bitmap.close()}
 }
 return result
}
