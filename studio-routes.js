import {creative,planIntro,canPlan} from './star-creative.js';
import {esc,button} from './view.js';
import {brand,latest,parts} from './marketing.js';
import {copy,keys,frame} from './studio-render.js';
import {studioHistory,studioRow,sourceRow,reviewPiece,savePiece,download,preview} from './studio.js';
import {rateLimit} from 'express-rate-limit';

const labels={approved:'Aprovada',review:'Em revisão',rejected:'Reprovada'};
const link=([workspace,company],params={})=>'/admin/agentes/marketing/estudio?'+new URLSearchParams({workspace,company,...params});
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${esc(value)}">`;
export function studioLink(scope,source){
 return `<a class="admin-action" href="${esc(link(scope,source?{source}:{}))}">${source?'Adaptar no Estúdio Criativo':'Estúdio Criativo'}</a>`;
}
function editor(scope,version,d,parent,source,form){
 const field=(name,label,max)=>`<label>${label} · até ${max} caracteres<input name="${name}" type="text" value="${esc(d[name])}" maxlength="${max}" ${name==='brand'&&process.env.PILOT_ONLY==='1'?'readonly':''} required></label>`;
 return form(link(scope),`${d.template?hidden('template',d.template):''}${hidden('version',version)}${hidden('parent',parent)}${hidden('source',source)}${hidden('operation','create')}
 <h2>${parent?'Preparar revisão':'Criar campanha'}</h2>
 <p>${source?'Adapte o texto aprovado aos limites de cada quadro.':'Escreva as quatro etapas da sua mensagem.'} O post usa atenção, desejo e ação. Os outros formatos incluem as quatro etapas.</p>
 <div class="mk-grid">${field('brand','Marca',45)}
 <label>Campanha<select name="campaign">${['Educativa','Promocional','Remarketing'].map(v=>`<option ${v===d.campaign?'selected':''}>${v}</option>`).join('')}</select></label>
 ${keys.map((k,i)=>field(k,parts[k],[80,140,110,48][i])).join('')}
 <label>Destino do botão da página<input name="link" type="url" placeholder="https://" maxlength="500" value="${esc(d.link)}"></label>
 <div><label>Fundo <input type="color" name="base" value="${esc(d.base)}"></label> <label>Destaque <input type="color" name="accent" value="${esc(d.accent)}"></label></div></div>
 ${hidden('logo',d.logo)}<label>Logotipo opcional · PNG ou JPEG de até 2 MB<input type="file" accept="image/png,image/jpeg" data-studio-logo></label>
 <label><input type="checkbox" data-remove-logo> Remover logo existente</label>
 <label><input type="checkbox" required name="rights" value="yes"> Confirmo os direitos de uso e conferi a identidade da marca.</label>
 <p role="status" data-studio-message></p>${button('Salvar para revisão')}`,'mk-form');
}
function proof(scope,row,version,form){
 const d=JSON.parse(row.data);
 const {caption,script}=copy(d);
 const image=asset=>`<img alt="Prévia ${asset}" loading="lazy" src="${esc(link(scope,{id:row.id,asset}))}">`;
 const stale=row.replaced||row.version!==version;
 const submit=controls=>form(link(scope),hidden('id',row.id)+controls,'mk-form');
 return `<article><small>${d.campaign} · ${labels[row.status]} · briefing v${row.version}</small>
 <h2>${esc(d.attention)}</h2><p>${esc(d.brand)} · ${esc(row.actor)}${row.reviewer?' · Revisão por '+esc(row.reviewer):''}</p>
 <div class="mk-grid"><div class="studio-post">${image('post0')}</div><div><strong>Legenda</strong><p>${esc(caption)}</p><strong>Roteiro do Reel</strong><p>${esc(script)}</p></div></div>
 ${['slide','story'].map((f,i)=>`<h3>${i?'Stories e cenas do Reel':'Carrossel'}</h3><div class="studio-strip">${keys.map((_,n)=>image(f+n)).join('')}</div>`).join('')}
 <p>A página usa o mesmo texto e as cores acima. ${d.link?'Destino do botão · '+esc(d.link):'Sem link, a chamada aparece como texto.'}</p>
 ${!stale&&row.status==='approved'?`<a href="/admin/agentes/marketing/calendario?${esc(new URLSearchParams({workspace:scope[0],company:scope[1],piece:row.id}))}">Agendar esta peça</a>`:''}
 ${stale?'<p>Versão anterior. Exportação desativada.</p>':row.status==='review'?submit(`<p>Confira o texto, os cortes, o destino e os direitos de uso antes de aprovar todos os formatos.</p><button class="button" name="operation" value="approved">Aprovar conjunto</button> <button class="button" name="operation" value="rejected">Reprovar</button>`):row.status==='approved'?submit(`<button class="button" name="operation" value="zip">Baixar artes, textos e página (.zip)</button> <button class="button" name="operation" value="mp4">Renderizar Reel (.mp4)</button><p>Vídeo tipográfico sem áudio · 20 segundos. Aguarde a renderização.</p>`):''}</article>`;
}

export function studioRoutes(app,path){
 app.use(path,rateLimit({windowMs:60000,limit:100,keyGenerator:req=>req.user.email,standardHeaders:true,legacyHeaders:false}));
 app.get(path,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const {scope}=res.locals.marketing;
  const {id,source,asset,day}=req.query;
  let design;
  if(day!==undefined){
   if(!canPlan(scope)||id!==undefined||source!==undefined||typeof day!=='string'||!/^([1-9]|[12]\d|30)$/.test(day))return res.sendStatus(404);
   design=await creative(day);
   if(asset!==undefined){
    if(typeof asset!=='string'||!/^(post0|slide[0-3]|story[0-3])$/.test(asset))return res.sendStatus(404);
    return res.type('png').send(await frame(design,Number(asset.at(-1)),asset.slice(0,-1)));
   }
  }
  if(asset!==undefined)return preview(scope,id,asset,res);
  const profile=latest(scope);
  if(!profile)return res.status(409).send('Salve o briefing da empresa antes de criar peças.');
  const {version}=profile;
  const row=studioRow(scope,id),draft=sourceRow(scope,source,version);
  if((id&&!row)||(source&&!draft)||(source&&id))return res.sendStatus(404);
  const identity=JSON.parse(profile.data).identity;
  const colors=identity.match(/#[a-f0-9]{6}\b/gi)||[];
  const d=row?JSON.parse(row.data):design||{brand:brand(scope).name,base:colors[0]||'#152942',accent:colors[1]||'#f6b650',
   ...(draft?JSON.parse(draft.result).draft:{})};
  const history=studioHistory(scope);
  const home='/admin/agentes/marketing?'+new URLSearchParams({workspace:scope[0],company:scope[1]});
  const form=res.locals.form;
  res.locals.page('Estúdio Criativo',`<section class="admin-content"><div class="wrap agency-center mk">
   <nav><a href="${esc(home)}">← Agência de Marketing IA</a>${studioLink(scope)}</nav>
   <h1>Estúdio Criativo</h1><p>${esc(brand(scope).name)} · ${esc(identity)}</p>
   ${!row&&!draft?planIntro(scope,link,day):''}
   ${row?proof(scope,row,version,form):''}
   ${row&&(row.replaced||row.version!==version)?'':`<details ${row?'':'open'}><summary>${row?'Editar e criar nova versão':'Composição AIDA'}</summary>
   ${row?'<p>Salvar outra versão desativa a exportação da anterior.</p>':''}
   ${editor(scope,version,d,row?.id||'',row?.source||draft?.id||'',form)}</details>`}
   <h2>Últimas peças</h2>${history.map(r=>`<p><a href="${esc(link(scope,{id:r.id}))}">${esc(r.title)}</a> · ${labels[r.status]} · ${new Date(r.created).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</p>`).join('')||'<p>Nenhuma versão salva.</p>'}
   </div></section><script defer src="/studio.js"></script>`,{agencyStyles:true});
 });
 app.post(path,rateLimit({windowMs:60000,limit:12,keyGenerator:req=>req.user.email}),async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const {scope}=res.locals.marketing;
  const {operation,id}=req.body;
  if(['mp4','zip'].includes(operation))return download(scope,id,operation,res);
  const saved=operation==='create'?await savePiece(scope,req.body):reviewPiece(scope,id,operation)&&id;
  if(!saved)return res.status(422).send('Confira a versão, os limites de texto, as cores, o logo e o endereço HTTPS.');
  res.locals.go(link(scope,{id:saved}),'Peça atualizada.');
 });
}
