import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
test('Metas AM • período, adesão, duplicidade, validação e estorno',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'am-test-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 for(const file of ['am-goals.js','method.js','view.js','crm-enabled.js','migrations/am-sales-v1.sql']){
  cpSync(new URL(file,import.meta.url),join(dir,file));
 }
 writeFileSync(join(dir,'package.json'),'{"type":"module"}');
 writeFileSync(join(dir,'db.js'),`
 import {DatabaseSync} from 'node:sqlite';
 import {readFileSync} from 'node:fs';
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('./migrations/am-sales-v1.sql',import.meta.url),'utf8'));
 db.exec('CREATE TABLE outbound_prospects(id,data,day,opted_out)');
 export const run=(s,...a)=>db.prepare(s).run(...a);
 export const all=(s,...a)=>db.prepare(s).all(...a);
 export const get=(s,...a)=>db.prepare(s).get(...a);`);
 const {amGoals,totals}=await import(pathToFileURL(join(dir,'am-goals.js')));
 const {all}=await import(pathToFileURL(join(dir,'db.js')));
 const path='/admin/gestao-comercial',routes={};
 amGoals({post:(k,v)=>routes[k]=v,get:(k,v)=>routes.show=v});
 let html;
 const res={locals:{go:()=>{},page:(_,body)=>html=body,form:(_,body)=>body}};
 const add=(kind,company,amount)=>routes[path]({body:{company,kind,amount,day:'2025-01-03'}},res);
 const rows=()=>all('SELECT * FROM am_sales WHERE cancelled=0');
 assert.equal(totals(rows()).rate,null);
 for(let i=0;i<8;i++)add('diagnostic','Teste '+i);
 for(let i=0;i<4;i++)add('contract','Teste '+i);
 add('renewed','<B>');add('completion','C');add('completion','<B>');
 add('contract',' teste   0 ');add('contract','D','-1');add('bad','D');
 assert.deepEqual(totals(rows()),{contracts:4,diagnostics:8,completed:2,retained:1,sales:6188000,rate:50});
 routes.show({query:{mes:'2025-01'}},res);
 assert.match(html,/&lt;B&gt;/);
 routes.show({query:{mes:'2025-02'}},res);
 assert.match(html,/Nenhum resultado/);
 routes[path+'/estornar']({body:{id:rows().find(r=>r.kind==='diagnostic'&&r.company==='Teste 0').id}},res);
 assert.equal(rows().length,13);
 add('diagnostic','Teste 0','1500,50');
 assert.equal(totals(rows()).sales,6163050);
});
