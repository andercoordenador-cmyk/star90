import {pathToFileURL} from 'node:url';

// Offline only. Never import db.js here: importing it applies pending migrations.
export function preflight(env){
 const errors=[],warnings=[];
 const on=k=>env[k]==='1';
 const https=value=>{
  if(!URL.canParse(value))return false;
  const u=new URL(value);
  return u.protocol==='https:'&&!u.username&&!u.password;
 };
 for(const k of ['CRM_ENABLED','MARKETING_PAUSED','MARKETING_CAPTURE','MARKETING_SCHEDULER','MARKETING_IG_PUBLISH','MARKETING_INSIGHTS','REQUIRE_TURSO']){
  if(!['0','1',undefined].includes(env[k]))errors.push(k+' deve ser 0 ou 1.');
 }
 if(!https(env.APP_URL||env.RENDER_EXTERNAL_URL))errors.push('Configure a origem pública com HTTPS.');
 if((env.SESSION_SECRET||'').trim().length<32)errors.push('Use SESSION_SECRET aleatório de pelo menos 32 caracteres.');
 if(on('DEMO')||on('SDR_DEMO'))errors.push('Desative os modos de demonstração.');
 if(on('REQUIRE_TURSO')||env.TURSO_DATABASE_URL){
  if(!URL.canParse(env.TURSO_DATABASE_URL)||!['libsql:','https:'].includes(new URL(env.TURSO_DATABASE_URL).protocol)||!env.TURSO_AUTH_TOKEN?.trim())
   errors.push('Confira URL segura e token do Turso.');
 }else if(!env.DATABASE_PATH||env.DATABASE_PATH===':memory:')errors.push('Defina armazenamento persistente.');
 else warnings.push('Confirme volume persistente e backup do SQLite.');
 let grants;
 try{grants=JSON.parse(env.MARKETING_ACCESS||'[]')}catch{}
 if(!Array.isArray(grants)||!grants.length||grants.some(g=>!['email','workspace','company'].every(k=>typeof g?.[k]==='string'&&g[k].trim())||!g.email.includes('@'))){
  errors.push('Confira a lista de gestores e empresas em MARKETING_ACCESS.');
 }else if(on('MARKETING_CAPTURE')){
  for(const group of Map.groupBy(grants,g=>g.workspace).values()){
   if(new Set(group.map(g=>g.company)).size>1){
    warnings.push('Várias marcas no mesmo workspace. Gestores do CRM veem leads de todas elas.');
    break;
   }
  }
 }
 if(on('MARKETING_CAPTURE')&&!on('CRM_ENABLED'))errors.push('A captação exige CRM_ENABLED=1.');
 if(on('MARKETING_INSIGHTS')||on('MARKETING_IG_PUBLISH')){
  if(!/^\d+$/.test(env.META_INSTAGRAM_APP_ID||'')||!env.META_INSTAGRAM_APP_SECRET?.trim()||
    !/^[a-f0-9]{64}$/i.test(env.SDR_TOKEN_KEY||env.META_TOKEN_KEY||'')||
    !/^v\d+\.\d+$/.test(env.META_GRAPH_VERSION||'v27.0'))errors.push('Confira aplicação, versão e chave de proteção da Meta.');
 }
 if(!env.AGENCY_GROQ_API_KEY?.trim())warnings.push('IA externa indisponível sem chave Groq.');
 if(!on('MARKETING_PAUSED')&&!env.MARKETING_OPERATORS?.trim())warnings.push('Nenhum operador do botão de pausa global configurado.');
 if(on('MARKETING_PAUSED'))warnings.push('Pausa geral ativa. Captação e automações suspensas.');
 return {ok:errors.length===0,errors,warnings};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=preflight(process.env);
 console.log(JSON.stringify(result,null,2));
 if(!result.ok)process.exitCode=1;
}
