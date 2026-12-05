import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('consulta o recorte de CNPJs por segmento e município e exclui empresas já conhecidas',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'star90-catalog-'));
 try{
  process.env.CNPJ_CATALOG_PATH=join(folder,'catalog.json');
  await writeFile(process.env.CNPJ_CATALOG_PATH,JSON.stringify({month:'2026-11',sections:[
   {segment:'Distribuidoras técnicas',city:'Curitiba',state:'PR',companies:[
    {cnpj:'AA.AAA.AAA/0001-11',name:'Fornecedor Fictício',industry:'Comércio atacadista de máquinas'},
    {cnpj:'AA.AAA.AAA/0002-22',name:'Outra unidade fictícia',industry:'Comércio atacadista de máquinas'},
    {cnpj:'BB.BBB.BBB/0001-33',name:'Equipamentos Fictícios',industry:'Comércio atacadista de máquinas'},
    {cnpj:'CC.CCC.CCC/0001-44',name:'Distribuidora Fictícia',industry:'Comércio atacadista de máquinas'}
   ]}
  ]}));
  const {catalogCoverage,discoverCnpj,suggestedCnpjContact}=await import('../outbound-cnpj-catalog.js');
  const existing={names:new Set(['equipamentos ficticios']),cnpjs:new Set()};
  const filters={segment:'Distribuidoras técnicas',region:'Curitiba/PR'};
  assert.equal(catalogCoverage().month,'2026-11');
  assert.equal(discoverCnpj({...filters,region:'Curitiba/SC'},5,existing),null);
  assert.equal(discoverCnpj({...filters,segment:'Construção'},5,existing),null);
  const result=discoverCnpj(filters,1,existing);
  assert.equal(result.found,2);
  assert.equal(result.prospects.length,1);
  assert.equal(result.prospects[0].cnpj,'AAAAAAAA000111');
  assert.equal(result.prospects[0].domain,'cnpj:AAAAAAAA');
  assert.equal(result.prospects[0].fitCity,true);
  assert.equal(result.prospects[0].email,undefined);
  assert.equal(result.prospects[0].signal,undefined);
  assert.equal(suggestedCnpjContact('19.576.052/0001-39'),'https://fatorsolar.eco.br/contato/');
  assert.equal(suggestedCnpjContact('19.576.052/0002-10'),'');
  const next=discoverCnpj(filters,5,{...existing,cnpjs:new Set(['AAAAAAAA'])});
  assert.deepEqual(next.prospects.map(item=>item.name),['Distribuidora Fictícia']);
 }finally{
  delete process.env.CNPJ_CATALOG_PATH;
  await rm(folder,{recursive:true,force:true});
 }
});
