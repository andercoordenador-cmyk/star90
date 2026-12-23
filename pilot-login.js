import {save,latest,fields,specialists} from './marketing.js';
import {verify,randomUUID} from 'node:crypto';
import publicKey from './pilot-key.js';
import {run,get,tx} from './db.js';
export function acceptPilot(email,ticket){
 if(typeof ticket!=='string'||ticket.length>200)return false;
 const [role,expires,nonce,sig,...tail]=ticket.split('.');
 if(tail.length||role!=='owner'||!/^\d{13}$/.test(expires)||Number(expires)<=Date.now()||!nonce||!sig)return false;
 if(!verify(null,Buffer.from([role,expires,nonce].join('.')+'|'+email),publicKey,Buffer.from(sig,'base64url')))return false;
 const workspace='am-consultoria',company='star90';
 tx(()=>{
  if(get('SELECT 1 FROM users WHERE email=?',email))return;
  run('INSERT INTO users(email,password) VALUES(?,?)',email,randomUUID());
  run('INSERT INTO crm_scoped_users VALUES(?)',email);
  run('INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES(?,?,?)',workspace,email,role);
 });
 const grants=JSON.parse(process.env.MARKETING_ACCESS);
 if(!grants.some(g=>g.email===email))process.env.MARKETING_ACCESS=JSON.stringify([...grants,{workspace,company,email}]);
 const scope=[workspace,company,email];
 if(!latest(scope))save(scope,0,{
  ...Object.fromEntries(Object.keys(fields).map(k=>[k,''])),
  segment:'Consultoria e treinamento em gestão comercial',
  offerings:'Método STAR 90, diagnóstico comercial, consultoria e treinamento de equipes de vendas.',
  audience:'Empresários e gestores comerciais que querem organizar o processo de vendas e acompanhar a evolução da equipe.',
  pains:'Propostas sem retorno, falta de acompanhamento das oportunidades e dificuldade para identificar gargalos de conversão.',
  goals:'Gerar pedidos de diagnóstico comercial para o STAR 90 e acompanhar as oportunidades no CRM até a venda.',
  position:'Aplicar Situação, Tarefa, Ação e Resultado ao longo de 90 dias, com revisões em 30, 60 e 90 dias.',
  identity:'STAR 90 · Azul-marinho #081525 e dourado #E5BF68. Usar a identidade institucional de Anderson Magalhães.',
  tone:'Direto, didático e consultivo. Usar exemplos práticos e evitar promessas de resultados garantidos.',
  memory:'Agência interna exclusiva do STAR 90. Criar conteúdo original com AIDA. Não promover a agência como serviço para terceiros.',
  team:specialists
 });
 return true;
}
