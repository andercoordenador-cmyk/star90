export function grants(email){
 try{
  const rows=JSON.parse(process.env.MARKETING_ACCESS||'[]');
  return rows.filter(r=>r?.email===email&&typeof r.workspace==='string'&&typeof r.company==='string');
 }catch{return [];}
}
