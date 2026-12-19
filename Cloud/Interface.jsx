import React,{useRef,useState} from 'react'
import {Bell,Camera,Check,ChevronLeft,ChevronRight,ClipboardList,Copy,Home,PlusCircle,Settings2,UserRound,TriangleAlert,X} from 'lucide-react'

export function Dock({t,admin,worker,page}){
 const target=admin?'admin':worker?'maintenance':'dashboard'
 const links=[[target,ClipboardList,worker?t('المهام','Tasks'):admin?t('البلاغات','Reports'):t('بلاغاتي','Reports')],
 admin?['directory',Settings2,t('الإدارة','Manage')]:worker?['home',Home,t('الرئيسية','Home')]:['new',PlusCircle,t('بلاغ جديد','Report issue')],
 ['notifications',Bell,t('الإشعارات','Inbox')],['account',UserRound,t('حسابي','Account')]]
 const current=page.split('/')[0]
 return <div className="dock" role="navigation" aria-label={t('روابط سريعة','Quick links')}>{links.map(([href,Icon,label])=>
 <button key={href} aria-current={(current===href||(href===target&&['dashboard','track','report'].includes(current)))?'page':undefined} onClick={()=>{location.hash=href}}><Icon size={21}/>{label}</button>)}</div>
}

export function RefNumber({value,t}){
 const [copied,set]=useState(false),ref=useRef(null)
 async function copy(){
   try{await navigator.clipboard.writeText(value);set(true);setTimeout(()=>set(false),2400)}
   catch{const range=document.createRange();range.selectNodeContents(ref.current);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range)}
 }
 return <div className="refLine"><bdi ref={ref} dir="ltr">{value}</bdi>
 <button aria-label={t('نسخ رقم البلاغ','Copy reference')} onClick={copy}>{copied?<Check size={16}/>:<Copy size={16}/>}<span aria-live="polite">{copied?t('تم النسخ','Copied'):t('نسخ','Copy')}</span></button></div>
}

export function PhotoPicker({name,t,change,photos}){
 const input=useRef(null)
 function reset(){input.current.value='';change({target:input.current})}
 return <div className="photoBox">
 <label className="pickPhotos"><Camera size={20}/>{photos.length?t('تغيير الصور','Replace photos'):t('اختار الصور','Choose photos')}
 <input id={name} ref={input} type="file" accept="image/jpeg,image/png" name={name} multiple onChange={change}/></label>
 {!!photos.length&&<button type="button" onClick={reset}><X size={16}/>{t('مسح','Clear')} ({photos.length})</button>}</div>
}

export function AlertText({message,t,status,time,en}){
 const match=message.match(/^(URGENT - )?(.+?) - (Reopened - In Progress|Submitted|Assigned|Rejected|Under Review|In Progress|Closed|Resolved) - ([\s\S]*)$/)
 const Next=en?ChevronRight:ChevronLeft
 if(!match)return <span dir="auto">{message}<small>{time}</small></span>
 const [,urgent,number,state,title]=match
 return <><div className="noticeText"><div className="noticeMeta">
 <span className="tag" data-status={state}>{state.startsWith('Reopened')?t('أُعيد فتح البلاغ','Reopened'):status(state)}</span>
 {urgent&&<span className="flag"><TriangleAlert size={14}/>{t('عاجل','Urgent')}</span>}</div>
 <bdi>{title}</bdi><small dir="ltr">{number}</small><small>{time}</small></div><Next size={18}/></>
}

