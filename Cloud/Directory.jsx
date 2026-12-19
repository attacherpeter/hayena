import React,{useState,useEffect} from 'react'
import {Users,Tags,UserRound,Plus,ChevronLeft,ChevronRight,Download,SlidersHorizontal} from 'lucide-react'
import {token} from './Auth'
import './directory.css'
async function send(path,method='GET',body){
 const response=await fetch('/api/'+path,{method,headers:{Authorization:'Bearer '+token(),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 const result=await response.json()
 if(!response.ok)throw result.message||'Failed'
 return result.data
}
const phonePattern='[+]?[0-9][0-9 ()\\-]{5,23}[0-9]'
export function Profile({user,t,onProfile}){
 const [message,set]=useState(''),[busy,wait]=useState(false)
 async function save(e){
  e.preventDefault();wait(true);set('')
  try{
    const updated=await send('users/me','PATCH',Object.fromEntries(new FormData(e.currentTarget)))
    onProfile(updated);set(t('تم حفظ التعديلات','Profile saved'))
  }catch{set(t('راجع الاسم ورقم الهاتف وحاول تاني.','Check your name and phone and try again.'))}
  finally{wait(false)}
 }
 return <form className="profileForm" onSubmit={save}>
 <label>{t('الاسم بالكامل','Full name')}<input name="fullName" required minLength={2} maxLength={100} defaultValue={user.fullName}/></label>
 <label>{t('رقم الهاتف (اختياري)','Phone (optional)')}<input name="phone" type="tel" dir="ltr" pattern={phonePattern} maxLength={25} placeholder="01012345678" defaultValue={user.phone}/></label>
 {message&&<small role="status">{message}</small>}
 <button className="primary wide" disabled={busy}>{t('حفظ التعديلات','Save changes')}</button>
 <a href="#dashboard">{t('الرجوع للوحة التحكم','Back to dashboard')}</a></form>
}
export function Directory({t,user,en}){
 const [key,tab]=useState('users'),[data,set]=useState(),[row,edit]=useState(null),[q,find]=useState('')
 const [message,say]=useState(''),[busy,wait]=useState(false)
 const tabs={users:[UserRound,t('المستخدمين','Users')],teams:[Users,t('الفرق','Teams')],categories:[Tags,t('التصنيفات','Categories')]}
 const roles={Citizen:t('مواطن','Citizen'),Administrator:t('مسؤول','Administrator'),'Maintenance Member':t('عضو صيانة','Maintenance member')}
 const people=key==='users',team=key==='teams',self=row?._id===user.id
 const Back=en?ChevronLeft:ChevronRight
 async function load(){set(await send('directory'))}
 useEffect(()=>{if(user.role==='Administrator')load().catch(()=>say(t('تعذر تحميل البيانات','Unable to load records')))},[])
 if(user.role!=='Administrator')return <main className="wrap citizen">{t('الصفحة دي للإدارة فقط.','Administrator access only.')}</main>
 async function save(e){
   e.preventDefault()
   const form=new FormData(e.currentTarget),body=Object.fromEntries(form)
   body.active=self||form.has('active')
   if(team)body.memberIds=form.getAll('memberIds')
   if(self)body.role=user.role
   if(body.password&&new TextEncoder().encode(body.password).length>72)return say(t('كلمة المرور أطول من ٧٢ بايت.','Password exceeds 72 bytes.'))
   wait(true);say('')
   try{
    const saved=await send(key+(row._id?'/'+row._id:''),row._id?'PATCH':'POST',body)
    if(self){location.reload();return}
    edit(null);find('');say(t('تم الحفظ','Saved')+' · '+(saved.name||saved.fullName))
    await load()
   }catch(err){say(({TEAM_IN_USE:t('الفريق عنده بلاغات مفتوحة أو قابلة لإعادة الفتح. لازم يفضل نشط ومعاه عضو نشط.','Keep an active member and team while reports are open or can reopen.'),'Duplicate value':t('البريد ده مستخدم بالفعل.','Email already in use.'),INVALID_MEMBERS:t('راجع أعضاء الفريق.','Check team members.')})[err]||t('تعذر الحفظ. راجع البيانات وحاول تاني.','Could not save. Check the details and retry.'))}
   finally{wait(false)}
 }
 function change(k){tab(k);edit(null);say('');find('')}
 const rows=(data?.[key]||[]).filter(x=>[x.name,x.fullName,x.email].join(' ').toLowerCase().includes(q.toLowerCase().trim()))
 return <main className="wrap citizen directory">
 <a href="#admin"><Back size={18}/>{t('لوحة الإدارة','Dashboard')}</a>
 <h1>{t('إدارة الحي','Manage neighborhood')}</h1>
 <div className="stats">{Object.entries(tabs).map(([k,[Icon,label]])=><button key={k} disabled={busy} aria-pressed={key===k} onClick={()=>change(k)}><Icon size={19}/>{label}<strong>{data?.[k].length??'–'}</strong></button>)}</div>
 {message&&<p className="feedback" role="status">{message}</p>}
 {data&&!row&&<><div className="lineup toolsDir"><input type="search" placeholder={t('بحث بالاسم أو البريد','Search name or email')} aria-label={t('بحث','Search')} value={q} onChange={e=>find(e.target.value)}/><button className="primary" onClick={()=>{edit({active:true});say('')}}><Plus size={20}/>{t('إضافة','Add')}</button></div>
 <div className="queue">{rows.map(x=><button className="record" key={x._id} onClick={()=>{edit(x);say('');window.scrollTo(0,0)}}>
 <span>{x.fullName||x.name}<small>{people?roles[x.role]+' · '+x.email:team?t('عدد الأعضاء','Members')+' · '+x.memberIds.length:''}</small></span>
 <span className={'tag '+(!x.active?'off':'')}>{x.active?t('نشط','Active'):t('معطّل','Inactive')}</span>{t('تعديل','Edit')}</button>)}
 {!rows.length&&<p className="empty">{t('مفيش نتائج','No records')}</p>}</div></>}
 {row&&<form className="panel editor" onSubmit={save}>
 <h2>{row._id?t('تعديل','Edit'):t('إضافة','Add')} · {tabs[key][1]}</h2>
 <label>{t('الاسم','Name')}<input required minLength={2} maxLength={100} name={people?'fullName':'name'} defaultValue={row.name||row.fullName}/></label>
 {people&&<>
 <label>{t('البريد الإلكتروني','Email')}<input dir="ltr" name="email" type="email" required defaultValue={row.email}/></label>
 <label>{t('رقم الهاتف (اختياري)','Phone (optional)')}<input dir="ltr" name="phone" type="tel" pattern={phonePattern} defaultValue={row.phone}/></label>
 {!row._id&&<label>{t('كلمة المرور · ٨ أحرف على الأقل','Password · 8 characters minimum')}<input type="password" autoComplete="new-password" name="password" minLength={8} required/></label>}
 <label>{t('الدور','Role')}<select name="role" disabled={self} defaultValue={row.role||'Citizen'}>{Object.entries(roles).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
 <small>{t('اربط عضو الصيانة بفريق من تبويب الفرق. تغيير دوره يزيل عضويته من الفرق.','Assign members in Teams. Changing a maintenance role removes team memberships.')}</small></>}
 {team&&<fieldset><legend>{t('أعضاء الصيانة','Maintenance members')}</legend>
 {data.users.filter(x=>x.role==='Maintenance Member').map(x=><label className="check" key={x._id}><input type="checkbox" name="memberIds" value={x._id} defaultChecked={row.memberIds?.includes(x._id)}/>{x.fullName} · {x.email} {!x.active&&t('(معطّل)','(inactive)')}</label>)}</fieldset>}
 <label className="check"><input type="checkbox" name="active" disabled={self} defaultChecked={row.active}/>{t('نشط','Active')}</label>
 <div className="inline"><button className="primary" disabled={busy}>{t('حفظ','Save')}</button><button type="button" disabled={busy} onClick={()=>change(key)}>{t('إلغاء','Cancel')}</button></div>
 </form>}</main>
}
export function exportParams({from,to,page,...filters}){
 if(from)filters.from=new Date(from+'T00:00:00').toISOString()
 if(to){const d=new Date(to+'T00:00:00');d.setDate(d.getDate()+1);filters.until=d.toISOString()}
 return filters
}
export function ReportFilters({t,filters,change,initial,priorities,en,count}){
 const [error,fail]=useState(false),[busy,wait]=useState(false),[expanded,toggle]=useState(false)
 const invalid=filters.from&&filters.to&&filters.from>filters.to
 async function download(){
  wait(true);fail(false)
  try{
   const res=await fetch('/api/dashboard/export?'+new URLSearchParams(exportParams(filters)),{headers:{Authorization:'Bearer '+token()}})
   if(!res.ok)throw Error()
   const url=URL.createObjectURL(await res.blob()),a=document.createElement('a')
   a.href=url;a.download='hayena-reports.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
  }catch{fail(true)}finally{wait(false)}
 }
 return <><button className="advToggle" aria-controls="moreFilters" aria-expanded={expanded} onClick={()=>toggle(!expanded)}><SlidersHorizontal size={17}/>{expanded?t('إخفاء الفلاتر','Hide filters'):t('التاريخ والأولوية','Dates and priority')} {(filters.from||filters.to||filters.priority)&&' •'}</button><div id="moreFilters" className={'extraFilters '+(expanded?'expanded':'')}>
 <label>{t('من تاريخ','Created from')}<input type="date" value={filters.from} onChange={e=>change({from:e.target.value})}/></label>
 <label>{t('إلى تاريخ','Through')}<input type="date" value={filters.to} onChange={e=>change({to:e.target.value})}/></label>
 <label>{t('الأولوية','Priority')}<select name="priority" value={filters.priority} onChange={e=>change({priority:e.target.value})}><option value="">{t('كل الأولويات','All priorities')}</option><option value="Unassigned">{t('بدون فريق','Unassigned')}</option>{Object.entries(priorities).map(([k,label])=><option value={k} key={k}>{en?k:label}</option>)}</select></label>
 </div><div className="lineup filterActions"><button onClick={()=>change(initial)}><SlidersHorizontal size={16}/>{t('مسح الفلاتر','Clear filters')}</button>
 <button className="dark" disabled={busy||!!invalid} onClick={download}><Download size={17}/>{t('تصدير','Export')} CSV · {count}</button></div>
 {invalid&&<p role="alert">{t('تاريخ البداية لازم يكون قبل النهاية أو نفس اليوم.','Check the date range.')}</p>}
 {error&&<p role="alert">{t('تعذر التصدير، حاول تاني.','Export failed. Try again.')}</p>}</>
}

