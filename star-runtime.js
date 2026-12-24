import {readUrls} from './ig-pilot.js';
// Only dedicated STAR settings may enable storage in the standalone agency.
export function storage(env){
 const url=env.STAR_TURSO_URL?.trim(),token=env.STAR_TURSO_TOKEN?.trim();
 if(!url&&!token)return {DATABASE_PATH:':memory:'};
 if(!token||!/^libsql:\/\/[a-z0-9-]+(?:\.aws-[a-z]{2}-[a-z]+-[0-9]+)?\.turso\.io\/?$/i.test(url||''))throw Error('Confira STAR_TURSO_URL e STAR_TURSO_TOKEN.');
 return {REQUIRE_TURSO:'1',TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:token};
}
export function claimAgencyDb(db){
 db.exec('BEGIN IMMEDIATE');
 try{
  const marker=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='star90_internal_agency'").get();
  if(marker){
   if(!db.prepare("SELECT 1 FROM star90_internal_agency WHERE purpose='marketing-star90-v1'").get())throw Error('Banco incompatível.');
  }else{
   if(db.prepare("SELECT 1 FROM sqlite_master WHERE name NOT GLOB 'sqlite_*' LIMIT 1").get())
    throw Error('Use um banco vazio exclusivo da agência. Migrações canceladas.');
   db.exec("CREATE TABLE star90_internal_agency(purpose TEXT PRIMARY KEY)");
   db.exec("INSERT INTO star90_internal_agency VALUES('marketing-star90-v1')");
  }
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error}
}
export function agencyFetch(send){
 return (input,options={})=>{
  const url=new URL(input);
  const method=options.method||'GET';
  const feed=method==='GET'&&['https://trends.google.com/trending/rss?geo=BR','https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml'].includes(url.href);
  const ai=method==='POST'&&url.href==='https://api.groq.com/openai/v1/chat/completions'&&process.env.AGENCY_GROQ_API_KEY;
  const ig=process.env.META_INSTAGRAM_APP_ID&&method==='GET'&&url.origin==='https://graph.facebook.com'&&
   (Object.values(readUrls).includes(url.href)||['/v27.0/oauth/access_token','/v27.0/me','/v27.0/me/assigned_instagram_accounts'].includes(url.pathname))&&
   !url.searchParams.has('method');
  if(!feed&&!ai&&!ig)throw Error('Destino externo desativado.');
  return send(url.href,{...options,redirect:'error'});
 };
}
