import {get,run,tx} from './db.js';
import {dateOK} from './method.js';
import {area,button,esc,input} from './view.js';

const questions=[
 'Empresa, segmento e quantas pessoas vendem?',
 'Quem acompanha o comercial hoje?',
 'Onde as propostas são registradas (CRM, planilha, WhatsApp)?',
 'Quais são as etapas entre o primeiro contato e o fechamento?',
 'Quantas propostas são enviadas por mês?',
 'Quantas estão abertas hoje e qual o valor somado?',
 'Quantas não têm próxima ação, responsável ou data?',
 'Há quanto tempo estão paradas as três maiores?',
 'Quantas foram ganhas e perdidas nos últimos 3 meses?',
 'Quais os motivos de perda mais comuns?',
 'Existe reunião de acompanhamento? Com que frequência?',
 'O que já tentaram para melhorar e não funcionou?',
 'O que precisa estar diferente em 90 dias?',
 'Quem vai conduzir a revisão semanal?',
 'Quem decide a contratação e até quando?'
];
const tasks=[
 'Indicar o gestor que conduzirá a revisão',
 'Listar os vendedores participantes',
 'Extrair as propostas abertas (código, valor, data de envio, etapa, próxima ação)',
 'Extrair as propostas ganhas e perdidas dos últimos 3 meses',
 'Liberar o acesso necessário ao CRM ou à planilha',
 'Reservar o horário semanal de 45 minutos'
];
const agenda=[
 'Objetivo da implantação e o que não está incluído (5 min)',
 'Papel do dono, do gestor e dos vendedores (10 min)',
 'Como as propostas são registradas hoje (15 min)',
 'Calendário dos dias 30, 60 e 90 (10 min)',
 'Próximas ações, responsáveis e datas (5 min)'
];
const notice='Envie apenas os dados necessários. Troque nomes de compradores por códigos sempre que possível. Não digite senhas neste formulário.';
const record=(project,kind)=>get('SELECT data,version FROM client_preparation WHERE project=? AND kind=?',project,kind);
const values=row=>row?JSON.parse(row.data):[];
const complete=rows=>tasks.every((_task,i)=>rows[i]?.done);
export const onboardingReady=project=>complete(values(record(project,'onboarding')));
const text=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const checked=value=>value?' checked':'';
const escapeVersion=row=>`<input type="hidden" name="version" value="${row?.version||0}">`;

function clientPage(res,title,body){
 res.locals.page(title,`<section class="admin-content"><div class="wrap client-preparation">
  <div class="admin-heading"><h1>${esc(title)}</h1></div>${body}</div></section>`);
}
function save(req,res,kind,path,data,message,validate){
 if(req.clientPreview||req.user?.project!==req.project.id)return res.sendStatus(403);
 if(validate&&!validate(data))return res.locals.go(path,'Para concluir um item, informe responsável e prazo válidos.');
 const result=tx(()=>{
  const current=record(req.project.id,kind);
  if(String(current?.version||0)!==req.body?.version)
   return 'Este formulário mudou em outra janela. Confira a versão mais recente antes de salvar.';
  if(kind==='onboarding'&&complete(values(current))&&!complete(data)&&
   get('SELECT start FROM projects WHERE id=?',req.project.id)?.start)
   return 'Peça à consultoria para retirar a data de início antes de reabrir um item concluído.';
  run(`INSERT INTO client_preparation(project,kind,data,version) VALUES (?,?,?,1)
   ON CONFLICT(project,kind) DO UPDATE SET data=excluded.data,version=version+1,updated_at=CURRENT_TIMESTAMP`,
   req.project.id,kind,JSON.stringify(data));
  return message;
 });
 res.locals.go(path,result);
}

export function clientPreparation(router){
 router.get('/diagnostico',(req,res,next)=>{
  if(typeof req.query.etapa==='string'&&/^[1-5]$/.test(req.query.etapa))return next();
  const row=record(req.project.id,'diagnostic');
  const answers=values(row);
  const form=res.locals.form(req.root+'/diagnostico/rascunho',escapeVersion(row)+
   `<p>${notice}</p><div class="client-preparation-grid">`+questions.map((question,i)=>`
    <fieldset class="client-preparation-item"><legend>${i+1}. ${esc(question)}</legend>
     ${area('answer'+i,'Sua resposta',answers[i]?.text||'',false)}
     <label class="client-preparation-check"><input type="checkbox" name="unknown${i}"${checked(answers[i]?.unknown)}> Não sei</label>
    </fieldset>`).join('')+'</div>'+button('Salvar rascunho'),'panel');
  clientPage(res,'Diagnóstico',
   `<p>Você pode responder aos poucos e retomar depois. A opção “Não sei” registra a dúvida para revisão.</p>
    <p><a href="${esc(req.root)}/diagnostico?etapa=1">Abrir diagnóstico operacional anterior</a></p>`+form);
 });
 router.post('/diagnostico/rascunho',(req,res)=>{
  const body=req.body||{};
  const data=questions.map((_question,i)=>({
   unknown:body['unknown'+i]==='on',text:body['unknown'+i]==='on'?'':text(body['answer'+i],2000)
  }));
  return save(req,res,'diagnostic','/cliente/diagnostico',data,'Rascunho salvo.');
 });

 router.get('/onboarding',(req,res)=>{
  const row=record(req.project.id,'onboarding');
  const items=values(row);
  const form=res.locals.form(req.root+'/onboarding',escapeVersion(row)+
   `<h2>Preparação da implantação</h2><p>${items.filter(item=>item.done).length} de ${tasks.length} itens concluídos.</p>
    <p>${notice}</p><div class="client-preparation-grid">`+tasks.map((task,i)=>`
     <fieldset class="client-preparation-item"><legend>${esc(task)}</legend>
      ${input('owner'+i,'Responsável',items[i]?.owner||'','text',false)}
      ${input('due'+i,'Prazo',items[i]?.due||'','date',false)}
      <label class="client-preparation-check"><input type="checkbox" name="done${i}"${checked(items[i]?.done)}> Concluído</label>
     </fieldset>`).join('')+'</div>'+button('Salvar checklist'),'panel');
  clientPage(res,'Onboarding',`<p>Bem-vindo à implantação STAR 90. O dia 1 dos 90 só começa quando os itens abaixo estiverem prontos.</p>`+
   form+`<section class="panel"><h2>Reunião de abertura (45 minutos)</h2><ol>${agenda.map(item=>'<li>'+esc(item)+'</li>').join('')}</ol></section>`);
 });
 router.post('/onboarding',(req,res)=>{
  const body=req.body||{};
  const data=tasks.map((_task,i)=>({
   owner:text(body['owner'+i],300),due:text(body['due'+i],10),done:body['done'+i]==='on'
  }));
  return save(req,res,'onboarding','/cliente/onboarding',data,'Checklist salvo.',
   rows=>rows.every(({owner,due,done})=>(!due||dateOK(due))&&(!done||Boolean(owner&&due))));
 });
}
