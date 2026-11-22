import {readFileSync} from 'node:fs';
const payments=[];
const external={id:'pay_external',customer:'cus_1234',value:30.25,dueDate:'2099-01-01',externalReference:null,status:'PENDING'};
const upstream=globalThis.fetch;
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
globalThis.fetch=async (resource,options={})=>{
 const url=new URL(resource);
 if(url.hostname==='api.openai.com'){
  const params=JSON.parse(options.body);
  const input=JSON.parse(params.input);
  if(input.question==='Falha simulada')return json({},503);
  const answer=input.context.manual?{answer:'Registre o código interno da proposta.',facts:[],hypotheses:[],missing:'Quem é o responsável?',references:[1],proposals:[{group:2,field:0,value:'IA-72'}]}:{topic:input.question.includes('diagnóstico')?'diagnostico':'outro'};
  return json({output:[{content:[{type:'output_text',text:JSON.stringify(answer)}]}]});
 }
 if(url.hostname!=='api-sandbox.asaas.com')return upstream(resource,options);
 if(options.headers.access_token!=='test-provider-key')return json({},401);
 if(url.pathname==='/v3/customers')return json({data:url.searchParams.get('name')==='Cliente teste'?[{id:'cus_1234',name:'Cliente teste'}]:[]});
 if(url.pathname==='/v3/customers/cus_1234'){
  let missingDocument=false;
  try{missingDocument=JSON.parse(readFileSync(process.env.TEST_PROVIDER_STATE,'utf8')).missingDocument;}catch{}
  return json({id:'cus_1234',name:'Cliente teste',cpfCnpj:missingDocument?'':'12345678900'});
 }
 if(url.pathname==='/v3/payments'&&options.method==='POST'){
  const data=JSON.parse(options.body),id='pay_'+(payments.length+1);
  let failure;
  try{failure=JSON.parse(readFileSync(process.env.TEST_PROVIDER_STATE,'utf8')).creation;}catch{}
  if(failure==='rejected')return json({errors:[{code:'invalid_object',description:'Preencha o CPF ou CNPJ do cliente.'}]},400);
  if(failure==='unknown')return json({},503);
  const payment={...data,id,status:'PENDING',invoiceUrl:'https://sandbox.asaas.com/i/'+id};
  payments.push(payment);
  return json(payment);
 }
 if(url.pathname==='/v3/payments'){
  return json({data:payments.filter(row=>row.externalReference===url.searchParams.get('externalReference'))});
 }
 const [,id,pix]=url.pathname.match(/^\/v3\/payments\/([^/]+)(\/pixQrCode)?$/)||[];
 const payment=id===external.id?external:payments.find(row=>row.id===id);
 if(!payment)return json({},404);
 if(pix)return json({encodedImage:'eA==',payload:'PIX TESTE',expirationDate:'2099-01-01 12:00:00'});
 if(options.method==='DELETE'){payment.deleted=true;return json({deleted:true,id});}
 let status='PENDING';
 try{status=JSON.parse(readFileSync(process.env.TEST_PROVIDER_STATE,'utf8'))[id]||status;}catch{}
 return json({...payment,status,transactionReceiptUrl:status==='RECEIVED'?'https://sandbox.asaas.com/comprovante/'+id:null});
};
