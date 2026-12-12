import {createHash,timingSafeEqual} from 'node:crypto';

const construction='Site em construção';
const digest=value=>createHash('sha256').update(value).digest();

export function siteAccess(app){
 if(process.env.SITE_ACCESS_ENABLED!=='1')return;
 const password=process.env.SITE_ACCESS_PASSWORD;
 const expected=password?digest('am:'+password):null;
 app.use((req,res,next)=>{
  res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'});
  res.vary('Authorization');
  const credentials=/^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(req.get('Authorization')||'');
  if(expected&&credentials&&timingSafeEqual(digest(Buffer.from(credentials[1],'base64')),expected))return next();
  // Render checks this endpoint without credentials. It reports only the generic construction text.
  if((req.method==='GET'||req.method==='HEAD')&&req.path==='/healthz'){
   res.locals.construction=construction;
   return next();
  }
  if(expected)res.set('WWW-Authenticate','Basic realm="Acesso restrito", charset="UTF-8"');
  res.status(expected?401:503).type('text/plain; charset=utf-8').send(construction);
 });
}
