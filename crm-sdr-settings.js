import {all,get,run,tx} from './db.js';
import {z} from 'zod';

export const sdrPipeline='moveis-planejados';
export const stageTemplate=[
 ['new','Novo lead','open'],['attending','Em atendimento','open'],['qualifying','Em qualificação','open'],
 ['qualified','Qualificado','open'],['meeting','Reunião agendada','open'],['proposal','Proposta enviada','open'],
 ['negotiation','Em negociação','open'],['won','Ganho','won'],['lost','Perdido','lost']
];
const initialQuestions=[
 ['ambiente','Qual ambiente você quer planejar?'],['cidade','Em qual cidade fica o imóvel?'],
 ['fase','Em que fase está o imóvel?'],['prazo','Para quando você precisa dos móveis?']
];
export const automaticEvents={first_reply:'Primeira resposta enviada',qualifying:'Campos obrigatórios pendentes',
 qualified:'Qualificação concluída',negotiation:'Pedido de ajuste'};
export const trustedEvents={meeting:'Reunião confirmada',proposal:'Proposta enviada',won:'Venda confirmada',lost:'Perda confirmada'};
const defaults={
 auto:false,always:false,followupHours:72,entry:'new',start:'08:00',end:'18:00',days:[1,2,3,4,5],owner:null,knowledge:'',
 questions:initialQuestions.map(([id,label])=>({id,label,required:true,allowed:[]})),
 rules:{first_reply:'attending',qualifying:'qualifying',qualified:'qualified',negotiation:'negotiation'},
 trusted:{meeting:'meeting',proposal:'proposal',won:'won',lost:'lost'}
};
const clock=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const settingsSchema=z.object({
 auto:z.boolean(),always:z.boolean().default(false),followupHours:z.number().int().min(1).max(720).default(72),entry:z.string().max(80).default('new'),start:clock,end:clock,days:z.array(z.number().int().min(0).max(6)).min(1).max(7),
 owner:z.string().email().nullable(),knowledge:z.string().max(8000),
 questions:z.array(z.object({id:z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),label:z.string().min(1).max(250),
  required:z.boolean(),allowed:z.array(z.string().min(1).max(80)).max(20)})).min(1).max(12),
 rules:z.partialRecord(z.enum(Object.keys(automaticEvents)),z.string().max(80)),
 trusted:z.partialRecord(z.enum(Object.keys(trustedEvents)),z.string().max(80))
}).refine(s=>s.start<s.end&&new Set(s.questions.map(q=>q.id)).size===s.questions.length&&s.questions.some(q=>q.required));

export const readSdrSettings=workspace=>{
 const row=get('SELECT pipeline_id,data,version FROM crm_sdr_settings WHERE workspace_id=?',workspace);
 return row?{pipeline:row.pipeline_id,version:row.version,...JSON.parse(row.data)}:null;
};
export function installSdrTemplate(workspace){
 return tx(()=>seedSdrTemplate(workspace));
}
export function seedSdrTemplate(workspace){
 if(readSdrSettings(workspace))return false;
 run('INSERT INTO crm_pipelines (workspace_id,id,name) VALUES (?,?,?)',workspace,sdrPipeline,'Móveis planejados');
 stageTemplate.forEach(([id,name,kind],position)=>run(`INSERT INTO crm_pipeline_stages (workspace_id,pipeline_id,id,name,kind,position)
  VALUES (?,?,?,?,?,?)`,workspace,sdrPipeline,id,name,kind,position));
 run('INSERT INTO crm_pipeline_lead_limits VALUES (?,?,24,72,168,?)',workspace,sdrPipeline,'proposal');
 run('INSERT INTO crm_sdr_settings (workspace_id,pipeline_id,data) VALUES (?,?,?)',workspace,sdrPipeline,JSON.stringify(defaults));
 return true;
}
export const sdrStages=(workspace,pipeline)=>all(`SELECT id,name,position,kind FROM crm_pipeline_stages
 WHERE workspace_id=? AND pipeline_id=? AND archived_at IS NULL ORDER BY position,id`,workspace,pipeline);
export function inBusinessHours(settings,timezone,stamp){
 if(settings.always)return true;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(stamp);
 const values=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(values.weekday);
 const hour=values.hour+':'+values.minute;
 return settings.days.includes(day)&&hour>=settings.start&&hour<settings.end;
}
