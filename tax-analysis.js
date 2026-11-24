import {rateLimit} from 'express-rate-limit';
import {esc,button} from './view.js';

const clientRoute='/financeiro/tributos';
const adminRoute='/admin'+clientRoute;
const regimes={
 regular:{label:'Regime regular',env:'RTC_REGULAR_URL',endpoint:'/api/calculadora/observabilidade/regime-geral',repo:'regime-regular'},
 simples:{label:'Simples Nacional',env:'RTC_SIMPLES_URL',endpoint:'/api/calculadora/observabilidade/simples-nacional',repo:'simples-nacional'}
};
// One item adapted from the Receita Federal's regular-regime observability example.
const example=JSON.stringify({
 id:'6194602ea71cbf9431c236de4409d920',versao:'1.0.0',
 dhFatoGerador:'2027-03-10T10:00:00-03:00',municipio:4314902,uf:'RS',
 itens:[{numero:1,nbs:'122011200',cst:'200',cClassTrib:'200028',baseCalculo:1200,
  aliquotasNominais:{cbs:8.8,ibsEstadual:0.05,ibsMunicipal:0.05}}]
},null,2);
const rate=rateLimit({windowMs:15*60_000,limit:12});
const numeric=value=>(typeof value==='string'&&/^-?\d+(?:\.\d+)?$/.test(value)&&value.length<30)||Number.isFinite(value)?value:null;

function summary(result){
 const taxes=result.total?.tribCalc;
 const states=new Map();
 const allowed=new Set(['CALCULADO','CALCULO_SIMULADO','INCONSISTENCIA_ENTRADA','NAO_IMPLEMENTADO','FALHA_TECNICA']);
 for(const row of Array.isArray(result.objetos)?result.objetos:[]){
  const status=allowed.has(row?.estadoItem)?row.estadoItem:'OUTRO';
  states.set(status,(states.get(status)||0)+1);
 }
 return {estados:Object.fromEntries(states),cbs:numeric(taxes?.IBSCBSTot?.gCBS?.vCBS),
  ibs:numeric(taxes?.IBSCBSTot?.gIBS?.vIBS),impostoSeletivo:numeric(taxes?.ISTot?.vIS)};
}

async function explain(data){
 const key=process.env.OPENAI_API_KEY?.trim();
 if(!key)return '';
 const answer=await fetch('https://api.openai.com/v1/responses',{
  method:'POST',signal:AbortSignal.timeout(12_000),
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({model:process.env.OPENAI_MODEL?.trim()||'gpt-4.1-mini',store:false,max_output_tokens:800,
   instructions:'Explique em português simples os totais e estados retornados pelo motor oficial da Receita Federal. Não calcule, estime nem recomende alíquotas. Campos nulos são indisponíveis. Os totais só incluem itens calculados. Identifique itens simulados ou com inconsistência. Não interprete o resumo como valor a recolher.',
   input:JSON.stringify(data)})
 });
 if(!answer.ok)return '';
 const result=await answer.json();
 return result.output?.flatMap(item=>item.content||[]).filter(item=>item.type==='output_text').map(item=>item.text).join('\n').slice(0,5000)||'';
}

function page(req,res,{regime='regular',raw='',notice='',result,analysis=''}={}){
 const options=Object.entries(regimes).map(([key,value])=>`<option value="${key}" data-configured="${Boolean(process.env[value.env]?.trim())}"${regime===key?' selected':''}>${value.label}</option>`).join('');
 const sources=Object.values(regimes).map(value=>`<a href="https://github.com/ReceitaFederal/calculadora-rtc-${value.repo}">${value.label}</a>`).join(' · ');
 const form=res.locals.form(req.root?req.root+clientRoute:adminRoute,`<label>Regime<select name="regime">${options}</select></label>
  <div id="tax-import" hidden>
   <div class="client-actions"><button type="button" class="button" id="tax-example">Preencher exemplo do Regime Regular</button></div>
   <label for="tax-file">Carregar arquivo JSON</label><input id="tax-file" type="file" accept=".json,application/json">
   <p id="tax-import-status" role="status"></p>
  </div>
  <label for="tax-operation">Operação fiscal em JSON</label>
  <p id="tax-operation-help">Carregue um arquivo ou cole o JSON da operação. Use o exemplo apenas para demonstração.</p>
  <textarea id="tax-operation" name="operation" aria-describedby="tax-operation-help" rows="10" maxlength="32000" required>${esc(raw)}</textarea>
  <template id="tax-example-json">${esc(example)}</template>
  <p id="tax-engine-status" class="notice"${process.env[regimes[regime].env]?.trim()?' hidden':''}>O motor deste regime ainda precisa ser conectado para calcular.</p>
  <label><input type="checkbox" name="explain" value="1"> Explicar com IA usando apenas totais e contagem de itens por estado</label>
  ${button('Calcular tributos')}`);
 const data=result?summary(result):null;
 const output=data?`<div class="panel admin-panel"><h2>Resultado do motor da Receita</h2>
  <p>CBS: ${esc(data.cbs??'Indisponível')} · IBS: ${esc(data.ibs??'Indisponível')} · Imposto Seletivo: ${esc(data.impostoSeletivo??'Indisponível')}</p>
  <p>Totais consideram apenas os itens calculados. Confira o estado de cada item antes de usar o resultado.</p>
  <ul>${Object.entries(data.estados).map(([label,count])=>`<li>${label}: ${count}</li>`).join('')}</ul>
  <details><summary>Ver memória de cálculo e ocorrências</summary><pre class="admin-message">${esc(JSON.stringify(result,null,2))}</pre></details></div>`:'';
 res.locals.page('Análise tributária',`<section class="admin-content"><div class="wrap"><a href="${esc(req.root?req.root+'/financeiro':'/admin/financeiro')}">← Voltar ao Financeiro</a><h1>Análise tributária</h1>${req.clientPreview?'':'<script src="/tax-analysis.js" defer></script>'}
  <p>Simulação da Reforma Tributária do Consumo. Use o exemplo JSON do repositório referente ao seu regime.</p><p>${sources}</p>
  ${notice?`<p class="notice" role="status">${esc(notice)}</p>`:''}${form}${output}
  ${analysis?`<div class="panel admin-panel"><h2>Explicação da IA</h2><p class="admin-message">${esc(analysis)}</p></div>`:''}</div></section>`);
}

export function taxAnalysis(router,client=false){
 const path=client?clientRoute:adminRoute;
 router.get(path,(req,res)=>page(req,res));
 router.post(path,rate,async(req,res)=>{
  const {regime,operation:raw}=req.body;
  if(typeof regime!=='string'||!Object.hasOwn(regimes,regime)||typeof raw!=='string'||raw.length>32000)
   return page(req,res.status(422),{notice:'Selecione o regime e informe um JSON de até 32 mil caracteres.'});
  const redisplay={regime,raw};
  let operation;
  try{operation=JSON.parse(raw);}catch{
   return page(req,res.status(422),{...redisplay,notice:'O JSON está inválido. Confira o exemplo no repositório oficial.'});
  }
  if(!operation||typeof operation!=='object'||Array.isArray(operation))
   return page(req,res.status(422),{...redisplay,notice:'Informe um objeto JSON no formato do motor da Receita.'});
  const config=regimes[regime];
  const base=process.env[config.env]?.trim();
  if(!base)return page(req,res.status(503),{...redisplay,notice:client?'O cálculo deste regime ainda está indisponível. Entre em contato com a consultoria.':`O motor deste regime ainda não foi conectado. Configure ${config.env} com o endereço da instância oficial.`});
  try{
   const url=new URL(config.endpoint,base);
   const response=await fetch(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
    body:raw,signal:AbortSignal.timeout(15_000)});
   if(!response.ok)return page(req,res.status(502),{...redisplay,notice:`O motor respondeu com HTTP ${response.status}. Confira os campos exigidos no exemplo do regime escolhido.`});
   const result=await response.json();
   if(!result||!Array.isArray(result.objetos))throw Error('Resposta inesperada');
   const analysis=req.body.explain==='1'?await explain(summary(result)).catch(()=>''):'';
   return page(req,res,{...redisplay,result,analysis,notice:req.body.explain==='1'&&!analysis?'A explicação por IA está indisponível. O resultado do motor foi mantido.':''});
  }catch{
   return page(req,res.status(502),{...redisplay,notice:'Não foi possível receber o cálculo. Confira se a instância da Receita está ativa.'});
  }
 });
}
