import {readFileSync,statSync} from 'node:fs';
import {z} from 'zod';
import {normalizeCnpj} from './cnpj-lookup.js';
import {companyKey,normalize,safeUrl} from './outbound-research.js';
import publishedChannels from './materials/prospeccao-canais.json' with {type:'json'};

const channelByCnpj=new Map(Object.entries(publishedChannels));

const registry='https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/cadastros/consultas/dados-publicos-cnpj';
const snapshotFile=new URL('./materials/cnpj-catalog.json',import.meta.url);
const text=(max)=>z.string().trim().min(1).max(max);
const company=z.object({cnpj:z.string().refine(value=>Boolean(normalizeCnpj(value))).transform(normalizeCnpj),name:text(160),industry:text(160)});
const catalogSchema=z.object({
 month:z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/),
 sections:z.array(z.object({segment:text(100),city:text(100),state:z.string().regex(/^[A-Z]{2}$/),
  companies:z.array(company).min(1).max(10000)})).min(1).max(100)
});
const maxBytes=8*1024*1024;

function loadCatalog(){
 try{
  const path=process.env.CNPJ_CATALOG_PATH?.trim()||snapshotFile;
  if(statSync(path).size>maxBytes)throw Error('Catálogo maior que 8 MB');
  return catalogSchema.parse(JSON.parse(readFileSync(path,'utf8')));
 }catch(error){
  if(error.code!=='ENOENT'||process.env.CNPJ_CATALOG_PATH)console.warn('Catálogo de CNPJ indisponível. Confira o arquivo e seu formato.');
  return null;
 }
}

const catalog=loadCatalog();
const stateSuffix=/[\s,/-]([A-Za-z]{2})\s*$/;
export function catalogCoverage(){
 return catalog&&{month:catalog.month,sections:catalog.sections.map(({city,state,segment})=>({city,state,segment}))};
}
export const cnpjRoot=value=>normalizeCnpj(value).slice(0,8);
export const suggestedCnpjContact=value=>safeUrl(channelByCnpj.get(normalizeCnpj(value)))?.href||'';

export function discoverCnpj(filters,count,existing){
 if(!catalog)return null;
 const state=filters.region.match(stateSuffix)?.[1]?.toUpperCase();
 const city=normalize(state?filters.region.replace(stateSuffix,''):filters.region);
 const segment=normalize(filters.segment);
 const sections=catalog.sections.filter(row=>normalize(row.city)===city&&(!state||state===row.state)&&(
  normalize(row.segment)===segment||(segment.length>=5&&(' '+normalize(row.segment)+' ').includes(' '+segment+' '))));
 if(!sections.length)return null;

 const names=new Set(existing.names),roots=new Set(existing.cnpjs),prospects=[];
 let found=0;
 for(const section of sections){
  const ordered=[...section.companies].sort((a,b)=>Number(Boolean(suggestedCnpjContact(b.cnpj)))-Number(Boolean(suggestedCnpjContact(a.cnpj))));
  for(const company of ordered){
   const root=cnpjRoot(company.cnpj),key=companyKey(company.name);
   if(!root||!key||names.has(key)||roots.has(root))continue;
   roots.add(root);
   names.add(key);
   found++;
   if(prospects.length>=count)continue;
   const region=section.city+'/'+section.state;
   prospects.push({...company,domain:'cnpj:'+root,region,targetSegment:filters.segment,targetRegion:filters.region,
    fitSegment:true,fitCity:true,discoverySource:registry,registryMonth:catalog.month,
    matchReason:'Empresa ativa em '+region+'. A atividade cadastrada consta no recorte de '+section.segment+'.'});
  }
 }
 return {prospects,found,source:'Receita Federal',month:catalog.month};
}
