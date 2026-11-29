import {randomUUID} from 'node:crypto';
import {all,get,run} from './db.js';
import {dateOK,today,localDate} from './method.js';
import {button,esc,input} from './view.js';

const path='/admin/agenda';
const valid=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)&&dateOK(value.slice(0,10));
const format=value=>localDate(value.slice(0,10))+' às '+value.slice(11,16);

export function agendaBlocked(email,start,end){
 return Boolean(get('SELECT 1 FROM agenda_absences WHERE email=? AND starts_at<? AND ends_at>? LIMIT 1',email,end,start));
}

export function agendaAbsencePanel(res,email){
 const active=all('SELECT id,starts_at,ends_at FROM agenda_absences WHERE email=? AND ends_at>=? ORDER BY starts_at,id',email,today()+'T00:00:00');
 const rows=active.map(({id,starts_at,ends_at})=>`<li><p>${esc(format(starts_at)+' até '+format(ends_at))}</p>
  ${res.locals.form(path+'/ausencias/'+id,button('Remover ausência'),'')}</li>`).join('');
 return `<p>Bloqueie novos agendamentos na sua conta durante a ausência. Horário de Brasília.</p>
  ${res.locals.form(path+'/ausencias',input('start','Início','', 'datetime-local')+input('end','Fim','', 'datetime-local')+button('Salvar ausência'),'')}
  ${rows?'<ul class="admin-list">'+rows+'</ul>':'<p>Nenhuma ausência cadastrada para hoje ou datas futuras.</p>'}`;
}

export function agendaAbsenceRoutes(app){
 app.post(path+'/ausencias',(req,res)=>{
  const {start,end}=req.body;
  const section=path+'#ausencias';
  if(!valid(start)||!valid(end)||end<=start||end.slice(0,10)<today())return res.locals.go(section,'Informe um período válido para a ausência.');
  run('INSERT INTO agenda_absences(id,email,starts_at,ends_at) VALUES(?,?,?,?)',randomUUID(),req.user.email,start+':00',end+':00');
  res.locals.go(section,'Ausência registrada.');
 });
 app.post(path+'/ausencias/:id',(req,res)=>{
  const removed=run('DELETE FROM agenda_absences WHERE id=? AND email=?',req.params.id,req.user.email).changes;
  if(!removed)return res.sendStatus(404);
  res.locals.go(path+'#ausencias','Ausência removida.');
 });
}
