// Public identifiers from the Meta dashboard. No credentials here.
export const pilot={
 app:'1482977880618792',configuration:'1542498341067796',business:'1171202281913728',
 account:'17841452396763194',username:'andersonmagalhaes.am',origin:'https://piloto-star90.onrender.com'
};
export const unified=()=>process.env.PILOT_ONLY==='1';
export function unifiedLogin(redirect,state){
 return 'https://www.facebook.com/dialog/oauth?'+new URLSearchParams({
  client_id:pilot.app,config_id:pilot.configuration,redirect_uri:redirect,state,
  display:'popup',prompt:'login',override_default_response_type:'true',response_type:'code'
 });
}
export async function unifiedAccount(request,ensure,code,cfg,r){
 let stage='permissões';
 try{
  ensure(r.expected===pilot.username&&r.scopes==='instagram_basic');
  const base='https://graph.facebook.com/'+cfg.version;
  stage="troca do código";
  const token=await request(base+'/oauth/access_token?'+new URLSearchParams({
   client_id:cfg.app,client_secret:process.env.META_INSTAGRAM_APP_SECRET.trim(),redirect_uri:cfg.redirect,code
  }));
  ensure(typeof token.access_token==='string'&&token.access_token.length>0);
  stage='consulta do portfólio';
  const owner=await request(base+'/me?fields=client_business_id',token.access_token);
  stage='identificação do portfólio';
  ensure(String(owner.client_business_id)===pilot.business);
  stage='consulta das contas';
  const accounts=await request(base+'/me/assigned_instagram_accounts?fields=id,username',token.access_token);
  stage='seleção de uma única conta';
  ensure(Array.isArray(accounts.data)&&accounts.data.length===1&&!accounts.paging?.next);
  stage='identificação do perfil';
  const me=accounts.data[0];
  ensure(String(me.id)===pilot.account&&me.username?.toLowerCase()===pilot.username);
  // Meta may omit expires_in. Never keep the token beyond the configured 60 days.
  return {token:{...token,expires_in:token.expires_in??60*86400},
   me:{user_id:me.id,username:me.username,account_type:'PROFESSIONAL'}};
 }catch(error){
  const suffix=Number.isSafeInteger(error?.metaCode)?' (Meta '+error.metaCode+')':'';
  throw new PilotLoginError('Falha na etapa de '+stage+suffix+'.');
 }
}
export class PilotLoginError extends Error {}

const endpoint='https://graph.facebook.com/v27.0/'+pilot.account;
export const readUrls=Object.freeze({
 profile:endpoint+'?fields=id,username,biography',
 media:endpoint+'/media?fields=id,caption,media_type,media_product_type,timestamp,permalink&limit=25',
 simple:endpoint+'/media?fields=id,caption,media_type,timestamp&limit=25'
});
