import test from 'node:test';
import assert from 'node:assert/strict';
import {plan} from '../star-plan.js';
Object.assign(process.env,{DATABASE_PATH:':memory:',TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',PILOT_ONLY:'1'});
const {planView,decidePlan,overlaps}=await import('../star-plan-view.js');
const {run,all}=await import('../db.js');
test('30 dias e aprovação isolada',()=>{
 const scope=['am-consultoria','star90','gestor@piloto.example'];
 assert.equal(plan.length,30);
 assert.deepEqual(["Reel","Carrossel","Imagem","Story"].map(f=>plan.filter(p=>p.format===f).length),[7,5,3,15]);
 assert.equal(plan[29].date,'2027-01-22');
 assert.equal(new Set(plan.map(p=>p.title)).size,30);
 assert.equal(overlaps([plan[0],plan[0]])[1].length,1);
 run("INSERT INTO crm_workspaces(id,name) VALUES (?,?)",scope[0],"AM");
 run('INSERT INTO crm_companies(workspace_id,id,name) VALUES(?,?,?)',...scope.slice(0,2),'STAR 90');
 let ids=[];
 const submit=(op,body,id)=>{ids.push(id);return body};
 assert.equal(planView(['x','y'],submit),'');
 assert.match(planView(scope,submit),/0\/30 aprovados/);
 const b={id:ids[0],operation:'plan-approve'};
 assert.equal(decidePlan(scope,b),false);
 b.confirm='yes';
 assert.equal(decidePlan(['x','y'],b),false);
 assert.ok(decidePlan(scope,b));
 assert.match(planView(scope,submit),/1\/30 aprovados/);
 assert.ok(decidePlan(scope,{...b,operation:'plan-reset'}));
 assert.equal(all('SELECT * FROM star_plan_reviews').length,0);
 assert.equal(all('SELECT * FROM editorial_jobs').length,0);
});
test('composições do piloto respeitam limites e datas',async()=>{
 const {creative,canPlan}=await import('../star-creative.js');
 const {frame,normalizeLogo}=await import('../studio-render.js');
 assert(!canPlan(['am-consultoria','outro']));
 await assert.rejects(creative('31'));
 for(let n=1;n<=30;n++){
  const d=await creative(n);
  assert.ok(d.attention.length>0&&d.attention.length<=80);
  assert.ok(d.interest.length<=140&&d.desire.length<=110&&d.action.length<=48);
  if(n===1){
   assert.equal(d.logo,'');
   assert.ok((await frame(d,0,'post')).length>1000);
  }
 }
});
test('roteiros em quatro cenas acompanham os sete Reels',async()=>{
 const {speech}=await import('../star-speech.js');
 const {creative,planIntro}=await import('../star-creative.js');
 const scope=['am-consultoria','star90'];
 for(const [i,p] of plan.entries()){
  const d=await creative(i+1);
  assert.equal(d.template,"press"+(i+1));
  assert.equal(!!speech[i+1],p.format==='Reel');
  if(p.format==='Reel'){
   assert.equal(speech[i+1].length,4);
   assert.match(planIntro(scope,()=>'',String(i+1)),/15–20s/);
  }
 }
});
