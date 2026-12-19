import {Directory} from './Directory.jsx'
import Auth,{clearSession,token,request} from './Auth'
import {UserRound} from 'lucide-react'
import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {MapPinHouse,Plus,Globe2,Search,Files,ArrowUpLeft,ArrowUpRight,Lightbulb,Droplets,Waves,Trash2,Construction,X,MapPin,Check,Menu,TriangleAlert,ChevronLeft,ChevronRight} from 'lucide-react'
import image from './neighborhood.png'
import '@fontsource-variable/cairo'
import './style.css'

import Citizen from './Citizen'
import {Dock} from './Interface'
import './responsive.css'
function App(){
 const [en,lang]=useState(sessionStorage.getItem("lang")==="en"),[menu,toggle]=useState(false)
 const [user,setUser]=useState(null),[page,setPage]=useState(location.hash.slice(1)),[loading,loadingSet]=useState(!!token())
 const t=(ar,eng)=>en?eng:ar
 const Arrow=en?ArrowUpRight:ArrowUpLeft, Next=en?ChevronRight:ChevronLeft
 const categories=[
  [Lightbulb,t('إنارة الشوارع','Street lighting'),'#fff0c7','#9c6000'],
  [Droplets,t('مياه الشرب','Water supply'),'#dff0ff','#2069a0'],
  [Waves,t('الصرف الصحي','Drainage'),'#d9f3ed','#14786a'],
  [Trash2,t('النظافة','Waste collection'),'#e6f2d7','#557921'],
  [Construction,t('الطرق','Roads'),'#ffe6d6','#bd4b22']
 ]
 const local=t('تجربة محلية فقط. البلاغات مش بتتبعت لأي جهة.','Local demo only. Reports are not sent to any authority.')
 const worker=user?.role==='Maintenance Member'
 const titles={new:t('بلّغ عن مشكلة','Report an issue'),track:t('تابع بلاغك','Track a report'),mine:worker?t('مهام الفريق','Team tasks'):user?.role==='Administrator'?t('الإدارة','Admin'):t('بلاغاتي','My reports'),detail:t('تفاصيل البلاغ','Report details'),success:t('اتحفظ بلاغك على الجهاز','Report saved on this device')}
 useEffect(()=>{sessionStorage.setItem('lang',en?'en':'ar');document.documentElement.dir=en?'ltr':'rtl';document.documentElement.lang=en?'en':'ar'},[en])

 const secured=/^(directory|maintenance|admin|dashboard|track|new|report|notifications)(\/|$)/.test(page)
 const pending=useRef('')
 const admin=user?.role==='Administrator'
 const target=worker?'maintenance':admin?'admin':'dashboard'
 const links=user?[[target,admin?t('البلاغات','Reports'):titles.mine],...(admin?[['directory',t('إدارة الحي','Manage')]]:worker?[]:[['new',titles.new]]),['notifications',t('الإشعارات','Inbox')],['home',t('الرئيسية','Home')]]:[['home',t('الرئيسية','Home')],['categories',t('أنواع البلاغات','Categories')],['how',t('إزاي بتشتغل؟','How it works')],['dashboard',titles.mine]]
 const menuButton=useRef(null)
 useEffect(()=>{
  if(!menu)return
  const away=e=>{if(!e.target.closest('header'))toggle(false)}
  const esc=e=>{if(e.key==='Escape'){toggle(false);menuButton.current?.focus()}}
  document.addEventListener('pointerdown',away)
  document.addEventListener('keydown',esc)
  return ()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',esc)}
 },[menu])
 useEffect(()=>{
  document.title=(links.find(([key])=>key===page)?.[1]||({login:t('تسجيل الدخول','Sign in'),register:t('إنشاء حساب','Register'),report:titles.detail,new:titles.new,account:t('حسابي','Account')})[page.split('/')[0]]||t('منصة بلاغات الحي','Neighborhood reporting'))+' | '+t('حيّنا','Hayena')
 },[page,en,user])
 const authPage=['register','login','account'].includes(page)||secured&&!user
 function open(p,i=''){toggle(false);location.hash=worker?'maintenance':p==='mine'?(user?.role==='Administrator'?'admin':'dashboard'):p+(i!==''?'/'+i:'')}
 function changeUser(person){setUser(person)}
 function signOut(){clearSession();pending.current='';setUser(null);location.hash='login'}
 useEffect(()=>{
   function route(){setPage(location.hash.slice(1));toggle(false);window.scrollTo(0,0)}
   window.addEventListener('hashchange',route)
   if(token())request('me').then(d=>setUser(d.user)).catch(()=>clearSession()).finally(()=>loadingSet(false))
   return ()=>window.removeEventListener('hashchange',route)
 },[])
 useEffect(()=>{if(!user&&!loading&&secured)pending.current=page
 else if(!authPage)pending.current=''},[page,user,loading])
 useEffect(()=>{if(['categories','how'].includes(page))document.getElementById(page)?.scrollIntoView()},[page,loading])
 const brand=<a className="brand" href="#home" onClick={()=>toggle(false)}><MapPinHouse size={39} strokeWidth={2.6}/>{t('حيّنا','Hayena')}</a>
 return <>
 <header id="home"><div className="wrap top">{brand}
 <nav id="mainnav" aria-label={t('القائمة الرئيسية','Main menu')} className={menu?'visible':''} onKeyDown={e=>{if(e.key==='Escape')menuButton.current?.focus()}}>{links.map(([key,label])=><a key={key} href={'#'+key} aria-current={((page||'home').split('/')[0]===key||(user&&key===target&&['dashboard','track','report'].includes(page.split('/')[0])))?'page':undefined} onClick={()=>toggle(false)}>{label}</a>)}</nav>
 <div className="tools"><button onClick={()=>{lang(!en);toggle(false)}}><Globe2 size={18}/>{t('English','العربية')}</button>
 <a className="dark account" onClick={()=>toggle(false)} href={user?'#account':'#login'}><UserRound size={18}/><span dir="auto">{user?user.fullName.split(' ')[0]:t('تسجيل الدخول','Sign in')}</span></a>
 <button ref={menuButton} aria-controls="mainnav" className="mobile" aria-label={t('القائمة','Menu')} aria-expanded={menu} onClick={()=>{toggle(!menu);if(!menu)requestAnimationFrame(()=>document.querySelector('#mainnav a')?.focus())}}>{menu?<X/>:<Menu/>}</button></div>
 </div></header>
 {loading?<main className="authPage"><p className="wrap">{t('لحظة واحدة…','Loading…')}</p></main>:authPage?<Auth onProfile={setUser} workerLogin={page==='maintenance'} adminLogin={page==='admin'} key={page} page={secured?'login':page} t={t} en={en} user={user} onLogin={person=>{changeUser(person);location.hash=person.role==='Maintenance Member'?'maintenance':person.role==='Administrator'?'admin':['admin','maintenance'].includes(pending.current)?'dashboard':pending.current||'dashboard'}} signOut={signOut}/>:page==='directory'?<Directory {...{user,t,en}}/>:secured?<Citizen key={page} {...{page,user,en,t,signOut,categories}}/>:<main>
 <div className="hero"><div className="wrap heroInner">
 <div className="copy">
 <div className="eyebrow"><i/>{t('منصة بلاغات الحي','Neighborhood reporting')}</div>
 <h1>{t('شايف مشكلة','See an issue')}<br/>{t('في ','in your ')}<em>{t('حيّك؟','area?')}<svg viewBox="0 0 170 16" preserveAspectRatio="none"><path d="M3 13Q67 -3 167 8Q83 6 4 16Z"/></svg></em></h1>
 <p>{t('بلّغ عن مشكلة في شارعك، حدّد مكانها، وتابع كل خطوة لحد ما تتحل.','Report a problem on your street, add its location and follow the repair from start to finish.')}</p>
 <div className="actions"><button className="primary" onClick={()=>admin||worker?open('mine'):open('new')}><Plus/>{admin||worker?titles.mine:titles.new}</button>{!admin&&!worker&&<button className="border" onClick={()=>open('track')}><Search size={21}/>{titles.track}</button>}</div>
 </div>
 <img src={image} alt={t('مجسّم لحي مصري فوقه علامة موقع','Miniature Egyptian neighborhood with a location pin')}/>
 </div></div>
 {!worker&&!admin&&<section className="wrap" id="categories">
 <h2>{t('عايز تبلّغ عن إيه؟','What would you like to report?')}</h2>
 <div className="cards">{categories.map(([Icon,label,bg,color],i)=><button key={i} className="card" onClick={()=>open('new',i)}><span style={{background:bg,color}}><Icon size={26}/></span>{label}<Arrow size={19}/></button>)}</div>
 </section>}
 <section className="wrap" id="how"><h2>{t('إزاي بتشتغل؟','How it works')}</h2>
 <div className="steps">{[[t('اكتب البلاغ','Describe the issue'),t('اختار النوع واكتب وصف واضح للمشكلة.','Pick a category and describe the problem.')],[t('حدّد المكان','Add the location'),t('حدّد الموقع واكتب أقرب علامة مميزة.','Pin the location and describe a landmark.')],[t('تابع برقم البلاغ','Track your report'),t('احتفظ بالرقم لعرض حالة البلاغ من حسابك.','Keep your reference to check progress from your account.')]].map(([name,desc],i)=><article key={i}><b>0{i+1}</b><h3>{name}</h3><p>{desc}</p></article>)}</div></section>
 </main>}
 <footer><div className="wrap">{brand}<small>{local}</small></div></footer>
 {user&&<Dock {...{t,admin,worker,page}}/>}
 </>
}
createRoot(document.getElementById('root')).render(<App/>)

