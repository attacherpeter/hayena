import {Profile} from './Directory.jsx'
import React,{useState} from 'react'
import {Eye,EyeOff,UserRound,Mail,Phone,LockKeyhole,ArrowRight,ArrowLeft,LogOut,CheckCircle2} from 'lucide-react'
import image from './neighborhood.png'
import './auth.css'

const sessionKey='hayena.jwt'
export const token=()=>sessionStorage.getItem(sessionKey)
export function clearSession(){sessionStorage.removeItem(sessionKey)}
export async function request(route,body){
  const res=await fetch('/api/auth/'+route,{
    method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{Authorization:'Bearer '+token()},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000),cache:'no-store'
  })
  if(!res.ok)throw Object.assign(new Error(),{status:res.status})
  return (await res.json()).data
}
function Field({label,name,icon:Icon,type='text',hint,t,problem,...props}){
 const [reveal,set]=useState(false)
 return <label className="field">{label}
 <span className="inputLine"><Icon size={19}/>
 <input {...props} name={name} required={name!=='phone'} aria-invalid={!!problem} type={reveal?'text':type} />
 {type==='password'&&<button type="button" aria-label={reveal?t('إخفاء كلمة المرور','Hide password'):t('إظهار كلمة المرور','Show password')} aria-pressed={reveal} onClick={()=>set(!reveal)}>{reveal?<EyeOff size={19}/>:<Eye size={19}/>}</button>}</span>
 {problem?<strong>{problem}</strong>:hint&&<small>{hint}</small>}</label>
}
export default function Auth({onProfile,workerLogin,adminLogin,page,t,en,onLogin,user,signOut}){
 const reg=page==='register'
 const [busy,wait]=useState(false),[errors,setErrors]=useState({}),[created,success]=useState(false)
 React.useEffect(()=>setErrors({}),[en]); const Back=en?ArrowLeft:ArrowRight
 const role={Citizen:t('مواطن','Citizen'),Administrator:t('مسؤول','Administrator'),'Maintenance Member':t('عضو فريق الصيانة','Maintenance member')}
 async function submit(e){
  e.preventDefault()
  if(busy)return
  const f=e.currentTarget
  const {fullName,phone,password,confirm,email}=Object.fromEntries(new FormData(f))
  const problems={}
  if(reg&&fullName.trim().length<2)problems.fullName=t('اكتب حرفين على الأقل','Use at least two characters')
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))problems.email=t('راجع البريد الإلكتروني','Enter a valid email address')
  if(!password||(reg&&(password.length<8||password.length>100)))problems.password=t('اكتب كلمة مرور من ٨ إلى ١٠٠ حرف','Enter a password of 8 to 100 characters')
  if(reg&&confirm!==password)problems.confirm=t('كلمتا المرور غير متطابقتين','Passwords do not match')
  setErrors(problems)
  if(Object.keys(problems).length){f.elements[Object.keys(problems)[0]].focus();return}
  wait(true)
  const credentials={email:email.trim().toLowerCase(),password}
  let registered=false
  try{
   if(reg&&!created){
    await request('register',{...credentials,fullName:fullName.trim(),phone:phone.trim()})
    registered=true;success(true)
   }
   const data=await request('login',credentials)
   sessionStorage.setItem(sessionKey,data.token)
   onLogin(data.user)
  }catch(err){
    setErrors({form:registered||created?t('اتعمل الحساب. جرّب تسجيل الدخول.','Account created. Please sign in.'):
    err.status===409?t('البريد ده مسجّل بالفعل. سجّل دخولك.','This email is already registered. Sign in instead.'):
    err.status===401?t('البريد أو كلمة المرور غير صحيحة.','Incorrect email or password.'):
    err.status===429?t('محاولات كتير. جرّب بعد دقيقة.','Too many attempts. Try again in a minute.'):
    err.status===400?t('راجع البيانات وحاول تاني.','Check your details and try again.'):
    t('تعذّر الاتصال بالخدمة. اتأكد إن السيرفر شغّال.','Cannot reach the service. Check the local server.')})
  }finally{wait(false)}
 }
 return <main className="authPage"><div className="wrap authLayout">
 <div className="authBox">
 <a href="#home" className="back"><Back size={18}/>{t('رجوع للرئيسية','Back to home')}</a>
 {user?<><h1>{t('حسابي','My account')}</h1><p dir="ltr">{user.email}</p><p>{role[user.role]}</p><Profile {...{user,t,onProfile}}/><button className="dark wide" onClick={signOut}><LogOut size={19}/>{t('تسجيل الخروج','Sign out')}</button></>:<>
 <h1>{workerLogin?t('دخول فريق الصيانة','Maintenance sign in'):adminLogin?t('دخول الإدارة','Admin sign in'):reg?t('إنشاء حساب','Create an account'):t('أهلاً بعودتك','Welcome back')}</h1>
 <p>{workerLogin?t('سجّل دخولك عشان تتابع مهام فريقك وتوثّق الإصلاحات.','Sign in to manage team tasks and document repairs.'):adminLogin?t('استخدم حساب المسؤول لمراجعة البلاغات وتوزيعها على الفرق.','Use your administrator account to review and assign reports.'):reg?t('سجّل كمواطن عشان تقدر تتابع بلاغاتك.','Join as a citizen to follow your reports.'):t('سجّل دخولك عشان تتابع بلاغاتك.','Sign in to keep track of your reports.')}</p>
 <form onSubmit={submit} noValidate aria-busy={busy}>
 {reg&&<Field label={t('الاسم بالكامل','Full name')} name="fullName" icon={UserRound} autoComplete="name" maxLength={100} dir="auto" problem={errors.fullName}/>}
 <Field label={t('البريد الإلكتروني','Email address')} name="email" type="email" dir="ltr" icon={Mail} autoComplete="username" placeholder="name@example.com" problem={errors.email}/>
 {reg&&<Field label={t('رقم الموبايل (اختياري)','Phone number (optional)')} name="phone" icon={Phone} type="tel" dir="ltr" autoComplete="tel" maxLength={25}/>}
 <Field t={t} label={t('كلمة المرور','Password')} name="password" type="password" icon={LockKeyhole} autoComplete={reg?'new-password':'current-password'} hint={reg?t('٨ أحرف على الأقل','At least 8 characters'):null} problem={errors.password}/>
 {reg&&<Field t={t} label={t('تأكيد كلمة المرور','Confirm password')} name="confirm" type="password" icon={LockKeyhole} autoComplete="new-password" problem={errors.confirm}/>}
 {errors.form&&<strong role="alert">{errors.form}</strong>}
 <button disabled={busy} className="primary">{busy?t('لحظة واحدة…','Please wait…'):reg&&!created?t('إنشاء حساب','Create account'):t('تسجيل الدخول','Sign in')}</button>
 </form>
 {(adminLogin||workerLogin)?<div className="swap"><a href="#login">{t('دخول المواطن','Citizen sign in')}</a></div>:<div className="swap">{reg?t('عندك حساب؟','Already registered?'):t('لسه معندكش حساب؟','New here?')} <a href={reg?'#login':'#register'}>{reg?t('سجّل دخولك','Sign in'):t('اعمل حساب جديد','Create an account')}</a></div>}
 {!reg&&!adminLogin&&!workerLogin&&<div className="staffSign"><a href="#admin">{t('دخول الإدارة','Admin sign in')}</a><a href="#maintenance">{t('دخول الصيانة','Maintenance sign in')}</a></div>}</>}
 </div>
 <aside><img src={image} alt=""/><div><CheckCircle2 size={21}/>{t('حيّنا أحلى بمشاركتك','A better neighborhood starts with you')}</div></aside>
 </div></main>
}


