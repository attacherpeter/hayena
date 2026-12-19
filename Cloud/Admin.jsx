import {ReportFilters,exportParams} from './Directory.jsx'
import {matches,selectReports} from './filters.mjs'
import React,{useState} from 'react'
import {Files,Inbox,ClipboardList,Users,ChevronLeft,ChevronRight,Search,TriangleAlert,CheckCircle2} from 'lucide-react'
import image from './neighborhood.png'
import './admin.css'

const priorities={Low:'منخفضة',Normal:'عادية',High:'عالية',Urgent:'عاجلة'}
const teamNames={'Electrical Repairs':'صيانة الكهرباء','Water and Drainage':'المياه والصرف','Street Services':'خدمات الشوارع'}
export const teamLabel=(name,en)=>en?name:teamNames[name]||name
const pending=r=>['Submitted','Under Review'].includes(r.status)
const initial={state:'',query:'',cat:'',urgent:false,page:0,priority:'',from:'',to:''}
export function AdminList({user,t,en,status,date,category,states,items,teams,categories}){
 const key='admin-filters-'+user.id
 const [filters,set]=useState(()=>({...initial,...JSON.parse(sessionStorage.getItem(key)||'null')}))
 function change(patch){
   const next={...filters,page:0,...patch}
   set(next);sessionStorage.setItem(key,JSON.stringify(next))
 }
 const {state,query,cat,urgent,page}=filters
 const Next=en?ChevronRight:ChevronLeft
 const categoryName=r=>category(categories.find(c=>c._id===r.categoryId)?.name)
 const teamName=r=>teamLabel(teams.find(c=>c._id===r.teamId)?.name,en)
 const inbox=items.filter(pending)
 const tiles=[
  [Files,t('كل البلاغات','All reports'),''],
  [Inbox,t('جديدة','New'),'Submitted'],
  [ClipboardList,t('قيد المراجعة','Under review'),'Under Review'],
  [Users,t('مع الفرق','With teams'),'teams']
 ]
 const results=selectReports(items,teams,exportParams(filters))
 .sort((a,b)=>Number(pending(b))-Number(pending(a))||Number(b.isEmergency)-Number(a.isEmergency)||Date.parse(a.createdAt)-Date.parse(b.createdAt))
 const pages=Math.ceil(results.length/10),current=Math.max(0,Math.min(page,pages-1))
 function turn(offset){change({page:current+offset});document.getElementById('queue')?.scrollIntoView()}
 return <div className="admin">
 <div className="welcome lineup"><div><h1>{t('أهلًا، ','Welcome, ')}<bdi title={user.fullName}>{user.fullName.split(' ')[0]}</bdi></h1>
 <p>{inbox.length?<>{t('بلاغات محتاجة قرارك','Awaiting your decision')} <b>{inbox.length}</b> · {t('منها عاجل','Flagged urgent')} <b>{inbox.filter(r=>r.isEmergency).length}</b></>:t('راجعت كل البلاغات الواردة.','All incoming reports reviewed.')}</p>
 {inbox.length>0&&<a href={'#report/'+inbox[0]._id} className="primary"><ClipboardList size={20}/>{t('راجع البلاغ التالي','Review next report')}</a>}
 </div><img src={image} alt=""/></div>
 <div className="stats">{tiles.map(([Icon,label,s])=><button key={s} aria-pressed={s===state} onClick={()=>change(s?{state:s}:initial)}><Icon size={21}/><span>{label}</span><strong>{results.filter(r=>matches(r,s)).length}</strong></button>)}</div>
 <div className="lineup queueTitle" id="queue"><h2>{t('سجل البلاغات','Report queue')} <span className="tag">{results.length}</span></h2>
 <button className="urgentToggle" aria-pressed={urgent} onClick={()=>change({urgent:!urgent})}><TriangleAlert size={17}/>{t('العاجلة فقط','Urgent only')}</button></div>
 <div className="toolbar">
 <div className="searchBox"><Search size={18}/><input type="search" value={query} aria-label={t('بحث','Search')} onChange={e=>change({query:e.target.value})} placeholder={t('ابحث بالرقم أو العنوان أو الفريق','Search reference, title or team')}/></div>
 <select aria-label={t('النوع','Category')} value={cat} onChange={e=>change({cat:e.target.value})}><option value="">{t('كل الأنواع','All categories')}</option>{categories.map(c=><option key={c._id} value={c._id}>{category(c.name)}</option>)}</select>
 <select aria-label={t('الحالة','Status')} value={state} onChange={e=>change({state:e.target.value})}><option value="">{t('كل الحالات','All statuses')}</option><option value="teams">{t('مع الفرق','With teams')}</option>{Object.keys(states).map(s=><option key={s} value={s}>{status(s)}</option>)}</select></div>
 <ReportFilters {...{t,filters,change,initial,priorities,en}} count={results.length}/>
 <div className="queue">
 {results.slice(current*10,current*10+10).map(r=><a key={r._id} className="ticket" href={'#report/'+r._id}>
 <div><span dir="auto">{r.title}</span>{r.isEmergency&&<em>{t('عاجل','Urgent')}</em>}<small><bdi>{r.reportNumber}</bdi> · {categoryName(r)}</small></div>
 <div className="assigned">{teamName(r)||t('بدون فريق','Unassigned')}<small>{date(r.createdAt)}</small></div>
 <span className="tag" data-status={r.status}>{status(r.status)}</span><Next size={18}/></a>)}
 {!results.length&&<div className="empty"><Inbox/><h3>{t('مفيش بلاغات مطابقة','No matching reports')}</h3><button onClick={()=>change(initial)}>{t('مسح الفلاتر','Clear filters')}</button></div>}
 </div>
 {pages>1&&<div className="lineup pager"><button disabled={!current} onClick={()=>turn(-1)}>{t('السابق','Previous')}</button><bdi>{current+1} / {pages}</bdi><button disabled={current+1>=pages} onClick={()=>turn(1)}>{t('التالي','Next')}</button></div>}
 </div>
}

export function AdminActions({r,t,en,update,busy,teams=[],author}){
 const [rejecting,choose]=useState(false),[reason,write]=useState('')
 const priority=p=>en?p:priorities[p]
 function submit(e){
   e.preventDefault()
   if(busy)return
   const values=Object.fromEntries(new FormData(e.currentTarget))
   if(rejecting){if(reason.trim())update('reject',{reason:reason.trim()})}
   else update('assign',values)
 }
 return <div className="panel decision">
 <div className="lineup"><b>{t('مقدّم البلاغ','Reported by')} · {author?.fullName||'—'}</b>
 {r.priority&&<span>{t('الأولوية','Priority')} · {priority(r.priority)}</span>}</div>
 {r.status==='Submitted'&&<button disabled={busy} className="primary" onClick={()=>update('review',{})}><ClipboardList size={19}/>{t('ابدأ المراجعة','Start review')}</button>}
 {r.status==='Under Review'&&<>
 <div className="choices">{[false,true].map(v=><button key={String(v)} disabled={busy} aria-pressed={rejecting===v} onClick={()=>choose(v)}>{v?t('رفض البلاغ','Reject report'):t('إسناد لفريق','Assign team')}</button>)}</div>
 <form onSubmit={submit}>
 {rejecting?<label>{t('سبب الرفض هيظهر للمواطن','The citizen will see this reason')}<textarea required name="reason" maxLength={500} value={reason} onChange={e=>write(e.target.value)}/></label>:<>
 <div className="pickTeam"><label>{t('فريق الصيانة','Maintenance team')}<select name="teamId" required defaultValue=""><option value="">{t('اختار فريق','Choose a team')}</option>{teams.map(team=><option key={team._id} value={team._id}>{teamLabel(team.name,en)}</option>)}</select></label>
 <label>{t('الأولوية','Priority')}<select name="priority" defaultValue={r.isEmergency?'Urgent':'Normal'}>{Object.keys(priorities).map(p=><option key={p} value={p}>{priority(p)}</option>)}</select></label></div>
 {!teams.length&&<p>{t('مفيش فريق نشط فيه أعضاء متاحين.','No active teams with available members.')}</p>}</>}
 <button className={rejecting?'primary':'dark'} disabled={busy||(rejecting?!reason.trim():!teams.length)}><CheckCircle2 size={19}/>{rejecting?t('تأكيد الرفض','Confirm rejection'):t('تأكيد الإسناد','Confirm assignment')}</button>
 </form></>}
 </div>
}


