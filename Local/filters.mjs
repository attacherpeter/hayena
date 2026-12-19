export const teamTranslations={'Electrical Repairs':'صيانة الكهرباء','Water and Drainage':'المياه والصرف','Street Services':'خدمات الشوارع'}
export function matches(r,s){
 return s==='teams'?['Assigned','In Progress'].includes(r.status):!s||r.status===s
}
export function selectReports(items,teams,f){
 const teamNames=new Map(teams.map(t=>[String(t._id),t.name]))
 const q=(f.query||'').trim().toLowerCase()
 return items.filter(r=>{
   const team=teamNames.get(String(r.teamId))
   const at=new Date(r.createdAt).getTime()
   return matches(r,f.state)&&(!f.cat||String(r.categoryId)===f.cat)&&
    (!(f.urgent===true||f.urgent==='true')||r.isEmergency||r.priority==='Urgent')&&
    (!f.priority||(f.priority==='Unassigned'?!r.teamId:r.priority===f.priority))&&
    (!f.from||at>=Date.parse(f.from))&&(!f.until||at<Date.parse(f.until))&&
    [r.reportNumber,r.title,team,teamTranslations[team]].join(' ').toLowerCase().includes(q)
 })
}
