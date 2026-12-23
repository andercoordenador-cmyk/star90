import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import sharp from 'sharp';
import {unzipSync} from 'fflate';
import {spawnSync} from 'node:child_process';
import {reel,landing,normalizeLogo} from '../studio-render.js';
import {form} from '../view.js';

process.env.DATABASE_PATH=':memory:';
delete process.env.TURSO_DATABASE_URL;
delete process.env.REQUIRE_TURSO;
const {run}=await import('../db.js');
const {fields,save}=await import('../marketing.js');
const {savePiece,reviewPiece,studioRow,download}=await import('../studio.js');
const {marketingRoutes}=await import('../marketing-routes.js');
const email='demo@example.test',a=['w','a',email],b=['w','b',email],other=['x','a',email];
process.env.MARKETING_ACCESS=JSON.stringify([a,b,other].map(([workspace,company])=>({workspace,company,email})));
run("INSERT INTO users(email,password) VALUES (?,'x')",email);
for(const w of ['w','x']){
 run('INSERT INTO crm_workspaces(id,name) VALUES (?,?)',w,w);
 run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES (?,?,'owner')",w,email);
}
const profile={...Object.fromEntries(Object.keys(fields).map(k=>[k,'Teste'])),team:['copy']};
for(const s of [a,b,other]){
 run("INSERT INTO crm_companies(workspace_id,id,name) VALUES (?,?,?)",s[0],s[1],s[1]);
 save(s,0,profile);
}
const input={version:1,rights:'yes',campaign:'Educativa',brand:'Horizonte',base:'#172b44',accent:'#efaa30',attention:'Você já conhece?',interest:'Conheça uma nova solução',desire:'Agilidade para sua equipe',action:'Fale conosco',link:'https://example.org/'};
test('recusa URL ativa, cor inválida, ausência de permissão e logo disfarçado',async()=>{
 for(const patch of [{link:'javascript:alert(1)'},{accent:'red'},{rights:''},{logo:'PHN2Zz4='},{attention:'a'.repeat(81)}])
  assert.equal(await savePiece(a,{...input,...patch}),undefined);
 const png=await sharp({create:{width:320,height:200,channels:3,background:'#ffffff'}}).png().toBuffer();
 const logo=await normalizeLogo(png.toString('base64'));
 assert.equal((await sharp(Buffer.from(logo,'base64')).metadata()).height,100);
 assert.doesNotMatch(landing({...input,brand:'<script>1</script>'}),/<script>/);
});
test('origem precisa de aprovação do mesmo briefing e marca',async()=>{
 const source=randomUUID();
 run(`INSERT INTO marketing_drafts(workspace_id,company_id,version,id,actor,created,objective,status)
 VALUES('w','a',1,?,?,1,'Teste','review')`,source,email);
 assert.equal(await savePiece(a,{...input,source}),undefined);
 run("UPDATE marketing_drafts SET status='approved' WHERE id=?",source);
 assert.equal(await savePiece(b,{...input,source}),undefined);
 assert.ok(await savePiece(a,{...input,source}));
});
test('versões isoladas e revisão invalidam a autorização anterior',async()=>{
 const id=await savePiece(a,input);
 for(const scope of [b,other]){
  assert.equal(studioRow(scope,id),undefined);
  assert.equal(reviewPiece(scope,id,'approved'),false);
  assert.equal(await savePiece(scope,{...input,parent:id}),undefined);
 }
 assert.ok(reviewPiece(a,id,'approved'));
 assert.equal(reviewPiece(a,id,'rejected'),false);
 const next=await savePiece(a,{...input,parent:id});
 assert.ok(next);
 assert.equal(await savePiece(a,{...input,parent:id}),undefined);
 assert.equal(await download(a,id,'zip',{sendStatus:n=>n}),403);
 assert.equal(await download(a,next,'mp4',{sendStatus:n=>n}),403);
 assert.ok(reviewPiece(a,next,'rejected'));
 assert.equal(await download(a,next,'zip',{sendStatus:n=>n}),403);
});
test('rotas do estúdio entregam prévia e pacote somente após aprovação para download',async t=>{
 const app=express();
 app.use(express.urlencoded({extended:false}));
 app.use((req,res,next)=>{
  req.user={email};req.crmWorkspace={id:'w'};
  res.locals.page=(_,html)=>res.send(html);
  res.locals.form=(url,body)=>form(url,body,'token');
  res.locals.go=url=>res.redirect(303,url);
  next();
 });
 marketingRoutes(app);
 const server=app.listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await new Promise(r=>server.once('listening',r));
 const root='http://127.0.0.1:'+server.address().port;
 const url=root+'/admin/agentes/marketing/estudio?workspace=w&company=a';
 const post=body=>fetch(url,{method:'POST',body:new URLSearchParams(body),redirect:'manual'});
 assert.match(await (await fetch(url)).text(),/Composição AIDA/);
 const editor=await (await fetch(url)).text();
 assert.match(editor,/name="operation" value="create"/);
 assert.equal(editor.match(/name="action"/g).length,1);
 const response=await post({...input,operation:'create'});
 assert.equal(response.status,303);
 const proof=root+response.headers.get('location');
 const id=new URL(proof).searchParams.get('id');
 assert.match(await (await fetch(proof)).text(),/Aprovar conjunto/);
 assert.equal((await fetch(proof.replace('company=a','company=b')+'&asset=post0')).status,404);
 const img=await fetch(proof+'&asset=post0');
 assert.equal(img.headers.get('content-type'),'image/png');
 assert.equal((await post({id,operation:'zip'})).status,403);
 assert.equal((await post({id,operation:'approved'})).status,303);
 const zip=await post({id,operation:'zip'});
 assert.equal(zip.status,200);
 const files=unzipSync(new Uint8Array(await zip.arrayBuffer()));
 assert.equal(Object.keys(files).length,12);
 for(const [name,data] of Object.entries(files)){
  if(!name.endsWith('.png'))continue;
  const info=await sharp(data).metadata();
  assert.equal(info.width,1080);
  assert.equal(info.height,name.startsWith('stories')?1920:1350);
 }
 assert.match(new TextDecoder().decode(files['index.html']),/https:\/\/example.org/);
 assert.match(new TextDecoder().decode(files['roteiro.txt']),/15–20s/);
});
test('mudança de briefing bloqueia exportação',async()=>{
 const id=await savePiece(b,input);
 assert.ok(reviewPiece(b,id,'approved'));
 save(b,1,profile);
 assert.equal(await download(b,id,'zip',{sendStatus:n=>n}),403);
});
test('FFmpeg produz Reel H.264 vertical com quatro cenas',async()=>{
 const data=await reel(input);
 const check=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,duration,nb_frames','-of','json','pipe:0'],{input:data});
 assert.equal(check.status,0);
 const [video]=JSON.parse(check.stdout).streams;
 assert.equal(video.codec_name,'h264');
 assert.deepEqual([video.width,video.height,Number(video.duration),Number(video.nb_frames)],[1080,1920,20,480]);
});
