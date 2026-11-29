import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

test('o modelo impede vínculos entre workspaces, empresas e pipelines incompatíveis',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  for(const migration of ['001','017'])db.exec(readFileSync(new URL('../migrations/'+migration+'.sql',import.meta.url),'utf8'));
  db.exec(`
   INSERT INTO users (email,password) VALUES ('user@example.test','test');
   INSERT INTO crm_workspaces (id,name) VALUES ('a','A'),('b','B');
   INSERT INTO crm_memberships (workspace_id,user_email,role) VALUES ('b','user@example.test','sales');
   INSERT INTO crm_companies (workspace_id,id,name,cnpj) VALUES
    ('a','company','Company','12345678000195'),('a','other','Other',NULL),('b','company-b','Company B','12345678000195');
   INSERT INTO crm_contacts (workspace_id,id,name) VALUES ('a','contact','Contact'),('b','other-contact','Other');
   INSERT INTO crm_company_contacts (workspace_id,company_id,contact_id) VALUES ('a','other','contact');
   INSERT INTO crm_pipelines (workspace_id,id,name) VALUES ('a','sales','Sales'),('a','renewals','Renewals');
   INSERT INTO crm_pipeline_stages (workspace_id,pipeline_id,id,name,position,kind) VALUES ('a','sales','open','Open',0,'open');
   INSERT INTO crm_opportunities (workspace_id,id,company_id,pipeline_id,stage_id,title)
    VALUES ('a','opp','company','sales','open','Deal');
  `);
  for(const statement of [
   "INSERT INTO crm_company_contacts VALUES ('a','company','other-contact',NULL,0,NULL)",
   "UPDATE crm_companies SET owner_email='user@example.test' WHERE workspace_id='a'",
   "UPDATE crm_opportunities SET pipeline_id='renewals' WHERE workspace_id='a'",
   "INSERT INTO crm_opportunity_contacts VALUES ('a','company','opp','contact',NULL)",
   "INSERT INTO crm_tasks (workspace_id,id,company_id,opportunity_id,title) VALUES ('a','task','other','opp','Task')"
  ])assert.throws(()=>db.exec(statement),/FOREIGN KEY constraint failed/);
  assert.throws(()=>db.exec("UPDATE crm_companies SET cnpj='12345678000195' WHERE workspace_id='a' AND id='other'"),/UNIQUE constraint failed/);
 }finally{
  db.close();
 }
});
