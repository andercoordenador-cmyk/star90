import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {get,run,all,tx} from './db.js';
import {brand,latest} from './marketing.js';
import {normalizeLogo,frame,bundle,reel} from './studio-render.js';

const plain=n=>z.string().trim().min(1).max(n).regex(/^[^\u0000-\u001f\u007f]+$/u);
const color=z.string().regex(/^#[0-9a-f]{6}$/i);
const schema=z.object({
 template:z.string().regex(/^(star30|portrait30|press([1-9]|[12][0-9]|30))$/).optional(),
 brand:plain(45),base:color,accent:color,attention:plain(80),interest:plain(140),desire:plain(110),action:plain(48),
 link:z.string().trim().max(500).refine(v=>!v||(URL.canParse(v)&&new URL(v).protocol==='https:'&&!new URL(v).username&&!new URL(v).password)),
 logo:z.string().max(32000).regex(/^[a-zA-Z0-9+/=]*$/).default(''),
 parent:z.union([z.uuid(),z.literal('')]).default(''),source:z.union([z.uuid(),z.literal('')]).default(''),
 campaign:z.enum(['Promocional','Educativa','Remarketing']),rights:z.literal('yes')
});
export function studioRow(scope,id){
 if(!brand(scope)||!z.uuid().safeParse(id).success)return;
 return get(`SELECT s.*,EXISTS(SELECT 1 FROM studio_pieces n WHERE n.workspace_id=s.workspace_id
  AND n.company_id=s.company_id AND n.parent=s.id) AS replaced
  FROM studio_pieces s WHERE workspace_id=? AND company_id=? AND id=?`,scope[0],scope[1],id);
}
export function sourceRow(scope,id,version){
 if(!brand(scope)||!z.uuid().safeParse(id).success)return;
 return get(`SELECT * FROM marketing_drafts WHERE workspace_id=? AND company_id=? AND id=? AND version=? AND status='approved'`,scope[0],scope[1],id,version);
}
export function studioHistory(scope){
 if(!brand(scope))return [];
 return all(`SELECT id,status,version,created,json_extract(data,'$.attention') AS title FROM studio_pieces
  WHERE workspace_id=? AND company_id=? ORDER BY created DESC LIMIT 20`,scope[0],scope[1]);
}
export async function savePiece(scope,body){
 if(!brand(scope))return;
 const parsed=schema.safeParse(body);
 if(!parsed.success)return;
 if(parsed.data.template&&parsed.data.template!=='star30'&&(process.env.PILOT_ONLY!=='1'||scope[0]!=='am-consultoria'||scope[1]!=='star90'))return;
 if(process.env.PILOT_ONLY==='1'&&parsed.data.brand!=='STAR 90')return;
 const {parent,source,rights,...data}=parsed.data;
 if(data.base.toLowerCase()===data.accent.toLowerCase())return;
 try{data.logo=await normalizeLogo(data.logo);}catch{return;}
 const version=Number(body.version);
 return tx(()=>{
  if(!brand(scope)||latest(scope)?.version!==version)return;
  const prior=parent&&studioRow(scope,parent);
  if(parent&&(!prior||prior.replaced||prior.version!==version||(prior.source||'')!==source))return;
  if(source&&!sourceRow(scope,source,version))return;
  const id=randomUUID();
  run(`INSERT INTO studio_pieces(workspace_id,company_id,id,version,source,parent,actor,created,data)
   VALUES(?,?,?,?,?,?,?,?,?)`,scope[0],scope[1],id,version,source||null,parent||null,scope[2],Date.now(),JSON.stringify({...data,rights}));
  return id;
 });
}
export function current(scope,id){
 const row=studioRow(scope,id);
 if(row&&!row.replaced&&latest(scope)?.version===row.version)return row;
}
export function reviewPiece(scope,id,status){
 if(!['approved','rejected'].includes(status))return false;
 return tx(()=>{
  if(current(scope,id)?.status!=='review')return false;
  return !!run(`UPDATE studio_pieces SET status=?,reviewer=?,reviewed=? WHERE workspace_id=? AND company_id=? AND id=? AND status='review'`,
   status,scope[2],Date.now(),scope[0],scope[1],id).changes;
 });
}
let rendering=false;
export async function download(scope,id,format,res){
 const row=current(scope,id);
 if(row?.status!=='approved'||!['zip','mp4'].includes(format))return res.sendStatus(403);
 if(rendering)return res.status(429).send('Estúdio ocupado. Tente novamente em instantes.');
 rendering=true;
 try{
  const d=JSON.parse(row.data);
  const output=await (format==='zip'?bundle(d):reel(d));
  if(current(scope,id)?.status!=='approved')return res.sendStatus(409);
  res.attachment('star90-'+id+'.'+format).send(output);
 }catch{
  res.status(503).send('Falha ao renderizar. Verifique o serviço de mídia.');
 }finally{rendering=false;}
}
export async function preview(scope,id,asset,res){
 const row=studioRow(scope,id);
 const match=typeof asset==='string'&&/^(post0|slide[0-3]|story[0-3])$/.test(asset);
 if(!match||!row)return res.sendStatus(404);
 const index=Number(asset.at(-1));
 const image=await frame(JSON.parse(row.data),index,asset.slice(0,-1));
 if(!brand(scope))return res.sendStatus(403);
 res.type('png').send(image);
}
