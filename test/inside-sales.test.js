import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,businessDue,open} from '../inside-sales.js';
const tz='America/Sao_Paulo';
const s={days:[1,2,3,4,5],start:'08:00',end:'18:00',inside:{enabled:true,holidays:['2026-09-07']}};
test('Sexta às 17h + duas horas úteis atravessa sábado, domingo e feriado local',()=>{
 const friday=Date.parse('2026-09-04T20:00Z');
 assert.ok(open(s,tz,friday));
 assert.equal(businessDue(s,tz,friday,120),Date.parse('2026-09-08T12:00Z'));
 assert.equal(businessDue(s,tz,friday+3600000),Date.parse('2026-09-08T11:00Z'));
 assert.equal(businessDue(s,tz,friday,45),friday+2700000);
});
test('MQL exige critério explícito, compatibilidade e campos obrigatórios',()=>{
 const q={...s,questions:[{id:'uso',required:true,allowed:[]},{id:'nome',required:true,allowed:[]}]};
 const data={uso:'Revenda',nome:'Ana'};
 assert.equal(evaluate(q,data).qualified,false);
 q.questions[0].allowed=['revenda'];
 assert.equal(evaluate(q,{uso:'Revenda'}).qualified,false);
 assert.equal(evaluate(q,{...data,uso:'próprio'}).qualified,false);
 assert.equal(evaluate(q,data).qualified,true);
});

import {agentFor,analyzeMessage} from '../crm-sdr-ai.js';
import {sealChannel,sendChannelMessage} from '../crm-sdr-meta.js';
import {methodology} from '../inside-sales.js';

test('Agente específico prevalece e o resumo interno não autoriza uma oferta',async t=>{
 const agents=[{name:'Geral',channel:'',focus:'Atendimento',greeting:''},{name:'Consultor',channel:'whatsapp',focus:'Diagnóstico',greeting:''}];
 const config={...s.inside,agents,secondMinutes:120,thirdMinutes:null,segment:'',icp:'',greeting:'Olá!'};
 assert.equal(methodology.safeParse({...config,agents:[agents[0],agents[0]]}).success,false);
 const settings={inside:methodology.parse(config),questions:[],knowledge:'O atendimento é remoto.'};
 assert.equal(agentFor(settings,'openwa').name,'Geral');
 const key=process.env.OPENAI_API_KEY;
 process.env.OPENAI_API_KEY='test';
 t.after(()=>{if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;});
 let payload;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  payload=JSON.parse(options.body);
  const data={event:'qualification',summary:'Cliente procura consultoria.',reply:'Custa cem reais.',answers:[]};
  return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(data)}]}]});
 });
 const result=await analyzeMessage({kind:'text',mode:'live',platform:'whatsapp',body:'Preciso de consultoria'},settings,{},null,[]);
 assert.equal(JSON.parse(payload.input).agent.name,'Consultor');
 assert.equal(result.summary,'Cliente procura consultoria.');
 assert.equal(result.reply,'');
});
test('WhatsApp Cloud recebe o ID de mídia no formato de vídeo',async t=>{
 const prev=process.env.SDR_TOKEN_KEY;
 t.after(()=>{if(prev===undefined)delete process.env.SDR_TOKEN_KEY;else process.env.SDR_TOKEN_KEY=prev;});
 process.env.SDR_TOKEN_KEY='b1'.repeat(32);
 const channel={workspace_id:'test',platform:'whatsapp',external_id:'3456789',mode:'live'};
 channel.secret=sealChannel('teste','test','whatsapp',channel.external_id);
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.match(url,/3456789\/messages$/);
  assert.deepEqual(JSON.parse(options.body),{to:'5511000000000',messaging_product:'whatsapp',recipient_type:'individual',type:'video',video:{id:'987654'}});
  return Response.json({messages:[{id:'confirmed'}]});
 });
 assert.equal(await sendChannelMessage(channel,'5511000000000','',null,'987654'),'confirmed');
});

import {thirdDue} from '../inside-sales.js';
test('Terceira tentativa distingue dias corridos de minutos úteis com feriado',()=>{
 const start=Date.parse('2026-09-02T15:00Z');
 const plan={...s,inside:{...s.inside,thirdDays:4}};
 assert.equal(thirdDue(plan,tz,start),Date.parse('2026-09-08T11:00Z'));
 assert.equal(thirdDue({...s,inside:{...s.inside,thirdMinutes:2400}},tz,start),Date.parse('2026-09-09T15:00Z'));
});
