import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';

const [checkout, revision] = process.argv.slice(2);
if (!checkout || !/^[a-f0-9]{40}$/.test(revision || '')) {
 throw Error('Uso: node scripts/import-agency-agents.mjs <checkout oficial> <commit completo>');
}
const git=(...args)=>execFileSync('git',['-C',checkout,...args],{encoding:'utf8',maxBuffer:2_000_000});
const read=path=>git('show',revision+':'+path);
const sources=[
 ['diretoria','Diretoria executiva','Síntese para decisões','support/support-executive-summary-generator.md'],
 ['comercial','Comercial','Diagnóstico de funil','sales/sales-pipeline-analyst.md'],
 ['comercial','Comercial','Descoberta comercial','sales/sales-discovery-coach.md'],
 ['marketing','Marketing','Conteúdo','marketing/marketing-content-creator.md'],
 ['financeiro','Financeiro','Planejamento e análise','finance/finance-fpa-analyst.md'],
 ['tecnologia','Tecnologia','Arquitetura de software','engineering/engineering-software-architect.md'],
 ['design','Design','Interfaces','design/design-ui-designer.md'],
 ['operacoes','Operações e projetos','Acompanhamento de projetos','project-management/project-management-project-shepherd.md'],
 ['pessoas','Pessoas e RH','Desenvolvimento de equipes','specialized/corporate-training-designer.md'],
 ['sucesso','Sucesso do cliente','Rascunhos de suporte','support/support-support-responder.md'],
 ['consultoria','Consultoria','Gestão da mudança','specialized/change-management-consultant.md']
];
const agents=sources.map(([department,departmentName,specialty,path])=>{
 const markdown=read(path);
 const front=markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
 const field=name=>front?.match(new RegExp('^'+name+': *(.+)$','m'))?.[1].trim()||'';
 const name=field('name'),description=field('description');
 if(!name||!description||markdown.length>48_000)throw Error('Revise o formato da definição: '+path);
 return {id:path.split('/').at(-1).slice(0,-3),name,description,avatar:field('emoji'),department,departmentName,specialty,path,markdown};
});
const license=read('LICENSE');
if(!license.startsWith('MIT License'))throw Error('Revise a licença antes de importar.');
const bundled=new URL('../knowledge/agency-agents/',import.meta.url);
writeFileSync(new URL('catalog.json',bundled),JSON.stringify({repository:'https://github.com/msitarzewski/agency-agents',revision,agents},null,2)+'\n');
writeFileSync(new URL('LICENSE',bundled),license);
