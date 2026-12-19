import {PhotoPicker} from './Interface'
import React,{useState,useEffect} from 'react'
import {ClipboardList,Wrench,CheckCircle2,ChevronLeft,ChevronRight,Search,Inbox,RotateCcw,Camera} from 'lucide-react'
import {teamLabel} from './Admin.jsx'
import image from './neighborhood.png'
import './maintenance.css'

const priorities={Urgent:'عاجلة',High:'عالية',Normal:'عادية',Low:'منخفضة'}
const priority=(p,en)=>en?p:priorities[p]
const reopened=r=>r.status==='In Progress'&&r.last?.oldStatus==='Resolved'
const done=r=>['Resolved','Closed'].includes(r.status)
const rank=r=>r.isEmergency?0:Object.keys(priorities).indexOf(r.priority)
const initial={state:'active',q:'',level:'',team:''}
export function TaskList({user,t,en,status,date,category,items,teams,categories}){
 const key='tasks-'+user.id
 const [filters,set]=useState(()=>JSON.parse(sessionStorage.getItem(key)||'null')||initial)
 function change(values){
   const next={...filters,...values}
   set(next);sessionStorage.setItem(key,JSON.stringify(next))
 }
 const {state,q,level,team}=filters
 const Next=en?ChevronRight:ChevronLeft
 const name=r=>teamLabel(teams.find(x=>x._id===r.teamId)?.name,en)
 const kind=r=>category(categories.find(x=>x._id===r.categoryId)?.name)
 const matches=(r,s)=>s==='active'?!done(r):s==='done'?done(r):s==='reopened'?reopened(r):r.status===s
 const tiles=[[ClipboardList,t('بانتظار البدء','Assigned'),'Assigned'],[Wrench,t('جاري الإصلاح','In progress'),'In Progress'],[CheckCircle2,t('مكتملة','Completed'),'done']]
 const sorted=[...items].sort((a,b)=>rank(a)-rank(b)||Number(reopened(b))-Number(reopened(a))||Date.parse(a.last?.changedAt)-Date.parse(b.last?.changedAt))
 const open=sorted.filter(r=>!done(r))
 const results=sorted.filter(r=>matches(r,state)&&(!level||level===r.priority)&&(!team||team===r.teamId)&&[r.title,r.reportNumber,kind(r),name(r)].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 return <div className="workshop">
 <div className="welcome lineup"><div><h1>{t('أهلًا، ','Welcome, ')}<bdi title={user.fullName}>{user.fullName.split(' ')[0]}</bdi></h1>
 <p>{teams.length?teams.map(x=>teamLabel(x.name,en)).join(' · '):t('حسابك مش مرتبط بفريق نشط.','No active team linked to this account.')}</p>
 {open.length?<a className="primary" href={'#report/'+open[0]._id}><Wrench size={19}/>{t('افتح المهمة التالية','Open next task')}</a>:!!teams.length&&<b>{t('مفيش مهام مفتوحة حاليًا.','No open tasks right now.')}</b>}</div>
 <img src={image} alt=""/></div>
 <div className="stats">{tiles.map(([Icon,label,s])=><button key={s} aria-pressed={state===s} onClick={()=>change({...initial,state:state===s?'active':s})}><Icon size={21}/><span>{label}</span><strong>{items.filter(r=>matches(r,s)).length}</strong></button>)}</div>
 <div className="lineup queueTitle"><h2>{t('مهام الفريق','Team tasks')} <span className="tag">{results.length}</span></h2>
 <button className="urgentToggle" aria-pressed={state==='reopened'} onClick={()=>change({...initial,state:state==='reopened'?'active':'reopened'})}><RotateCcw size={16}/>{t('أُعيد فتحها','Reopened')} · {items.filter(reopened).length}</button></div>
 <div className="toolbar">
 <div className="searchBox"><Search size={18}/><input type="search" aria-label={t('بحث','Search')} value={q} placeholder={t('ابحث برقم البلاغ أو العنوان','Search reference or title')} onChange={e=>change({q:e.target.value})}/></div>
 <select aria-label={t('الحالة','Status')} value={state} onChange={e=>change({state:e.target.value})}><option value="active">{t('المهام المفتوحة','Open tasks')}</option>{tiles.map(([,label,s])=><option key={s} value={s}>{label}</option>)}<option value="reopened">{t('أُعيد فتحها','Reopened')}</option></select>
 <select aria-label={t('الأولوية','Priority')} value={level} onChange={e=>change({level:e.target.value})}><option value="">{t('كل الأولويات','All priorities')}</option>{Object.keys(priorities).map(p=><option key={p} value={p}>{priority(p,en)}</option>)}</select>
 </div>
 {teams.length>1&&<select aria-label={t('الفريق','Team')} value={team} onChange={e=>change({team:e.target.value})}><option value="">{t('كل فرقي','All my teams')}</option>{teams.map(x=><option key={x._id} value={x._id}>{teamLabel(x.name,en)}</option>)}</select>}
 <div className="queue">
 {results.map(r=><a key={r._id} className="ticket" href={'#report/'+r._id}>
 <div><span dir="auto">{r.title}</span>{r.isEmergency&&<em>{t('عاجل','Urgent')}</em>}<small><bdi>{r.reportNumber}</bdi> · {kind(r)}</small></div>
 <div className="assigned">{t('الأولوية','Priority')} · {priority(r.priority,en)}<small>{date(r.last?.changedAt||r.createdAt)}</small>{teams.length>1&&<small>{name(r)}</small>}</div>
 <span className="tag" data-status={r.status}>{reopened(r)?t('أُعيد فتحها','Reopened'):r.status==='Assigned'?t('بانتظار البدء','Assigned'):status(r.status)}</span><Next size={18}/></a>)}
 {!results.length&&<div className="empty"><Inbox/><h3>{t('مفيش مهام مطابقة','No matching tasks')}</h3><button onClick={()=>change(initial)}>{t('عرض المهام المفتوحة','Show open tasks')}</button></div>}
 </div></div>
}

export function Repair({r,t,en,update,busy,last}){
 const [note,write]=useState(''),[pics,preview]=useState([]),[invalid,flag]=useState(false)
 useEffect(()=>()=>pics.forEach(url=>URL.revokeObjectURL(url)),[pics])
 function choose(e){
   const files=[...e.target.files]
   const bad=files.length>5||files.some(f=>!['image/jpeg','image/png'].includes(f.type)||f.size>5242880)
   flag(bad)
   if(bad)e.target.value=''
   preview(bad?[]:files.map(f=>URL.createObjectURL(f)))
 }
 function submit(e){
   e.preventDefault()
   if(busy||invalid||(!note.trim()&&!pics.length))return
   const form=new FormData(e.currentTarget)
   if(!pics.length)form.delete('proofPhotos')
   update('resolve',form)
 }
 return <div className="panel repair">
 <div className="lineup"><h2>{t('تنفيذ المهمة','Repair work')}</h2><b className="tag">{t('الأولوية','Priority')} · {priority(r.priority,en)}</b></div>
 {r.status==='Assigned'&&<button className="primary" disabled={busy} onClick={()=>update('start',{})}><Wrench size={19}/>{t('ابدأ الإصلاح','Start repair')}</button>}
 {r.status==='In Progress'&&<>
 {last?.oldStatus==='Resolved'&&<div className="returnNote"><b>{t('المواطن أعاد فتح البلاغ','Citizen reopened this report')}</b>{last.note&&<p dir="auto">{last.note}</p>}</div>}
 <p>{t('اكتب اللي اتصلح أو ارفع صورة بعد الإصلاح. الإثبات هيظهر للمواطن.','Describe the repair or upload a photo. The citizen will see this evidence.')}</p>
 <form onSubmit={submit}>
 <label>{t('تفاصيل الإصلاح','Repair note')}<textarea name="note" value={note} onChange={e=>write(e.target.value)} maxLength={1500} rows={3}/></label>
 <label htmlFor="proofPhotos">{t('صور بعد الإصلاح','After photos')}</label><PhotoPicker name="proofPhotos" t={t} change={choose} photos={pics}/>
 <small role={invalid?'alert':undefined}>{t('حتى ٥ صور JPEG أو PNG، بحد أقصى ٥ ميجا للصورة.','Up to 5 JPEG or PNG images, 5 MB each.')}</small>
 <div className="previews">{pics.map(url=><img key={url} src={url} alt={t('معاينة الإثبات','Preview')}/>)}</div>
 <button className="primary" disabled={busy||invalid||(!note.trim()&&!pics.length)}><CheckCircle2 size={19}/>{t('تأكيد الإصلاح','Confirm repair')}</button>
 </form></>}
 {done(r)&&<p role="status">{r.status==='Closed'?t('المهمة مغلقة.','Task closed.'):t('تم تسجيل الإصلاح وإخطار المواطن.','Repair recorded and citizen notified.')}</p>}
 </div>
}

