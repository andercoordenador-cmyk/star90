import {readFileSync} from 'node:fs';
const payments=[];
const meetings=new Map();
const external={id:'pay_external',customer:'cus_1234',value:30.25,dueDate:'2099-01-01',externalReference:null,status:'PENDING'};
const upstream=globalThis.fetch;
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
globalThis.fetch=async (resource,options={})=>{
 const url=new URL(resource);
 if(url.hostname==='brasilapi.com.br')return json({message:'Serviço temporariamente bloqueado'},403);
 if(url.hostname==='publica.cnpj.ws'){
  if(url.pathname!=='/cnpj/00000000000191')return json({message:'Limite temporário'},429);
  return json({razao_social:'Empresa Cadastral Teste S.A.',estabelecimento:{cnpj:'00000000000191',
   atividade_principal:{descricao:'Atividade de teste'},cidade:{nome:'Brasília'},estado:{sigla:'DF'}}});
 }
 if(url.hostname==='api.fathom.ai'){
  if(options.headers['X-Api-Key']!=='test-fathom-key')return json({},401);
  if(url.pathname==='/external/v1/meetings'&&url.searchParams.get('include_action_items')==='true')return json({items:[
   {recording_id:12345,meeting_title:'Reunião exemplo',recording_start_time:'2099-05-05T17:00:00Z',action_items:[{description:'Revisar a proposta',assignee:{name:'Anderson'}}]}
  ],next_cursor:null});
  if(url.pathname==='/external/v1/recordings/12345/summary')return json({summary:{markdown_formatted:'Resumo de teste <script>texto</script>'}});
  if(url.pathname==='/external/v1/recordings/12345/transcript')return json({transcript:[{speaker:{display_name:'Anderson'},text:'Oi, reunião de teste',timestamp:'00:00:01'}]});
  return json({},404);
 }
 if(url.hostname==='oauth2.googleapis.com')return json({access_token:'test-calendar-access',refresh_token:'test-calendar-refresh',scope:'openid email https://www.googleapis.com/auth/calendar.events.owned'});
 if(url.hostname==='openidconnect.googleapis.com')return json({email:'agenda@example.test',email_verified:true});
 if(url.hostname==='www.googleapis.com'){
  if(options.headers.Authorization!=='Bearer test-calendar-access')return json({},401);
  if(options.method==='POST'){
   const event=JSON.parse(options.body);
   if(event.description?.includes('/videochamada')&&!event.conferenceData){
    if(meetings.has(event.id))return json({},409);
    meetings.set(event.id,{id:event.id});
    return json({},503);
   }
   if(url.searchParams.get('conferenceDataVersion')!=='1'||event.conferenceData.createRequest.conferenceSolutionKey.type!=='hangoutsMeet')return json({},400);
   if(meetings.has(event.id))return json({},409);
   meetings.set(event.id,{hangoutLink:'https://meet.google.com/xyz-abcd-efg'});
   return json({conferenceData:{createRequest:{status:{statusCode:'pending'}}}});
  }
  const event=meetings.get(url.pathname.split('/').at(-1));
  if(options.method==='PATCH'&&event){
   const {location}=JSON.parse(options.body);
   if(location!==event.hangoutLink)return json({},400);
   event.location=location;
  }
  return event?json(event):json({},404);
 }
 if(url.hostname==='api.search.brave.com'){
  return json({web:{results:[
   {url:'https://prospect.example/servicos',title:'Manutenção industrial em Curitiba',description:'Empresa de médio porte'},
   {url:'https://prospect.example/contato',title:'Contato da mesma empresa'},
   {url:'https://already.example/servicos',title:'Empresa da fila'}
  ]}});
 }
 if(url.hostname==='api.hunter.io'){
  const domain=url.searchParams.get('domain');
  const organization=domain==='already.example'?'Empresa Teste':'Indústria Exemplo';
  return json({data:{organization,industry:'Manutenção industrial',emails:[
   {type:'personal',value:'fulano@'+domain,sources:[{uri:'https://'+domain+'/sobre'}]},
   {type:'generic',value:'comercial@'+domain,sources:[{uri:'https://'+domain+'/contato'}]}
  ]}});
 }
 if(url.hostname==='api.groq.com'){
  if(url.pathname!=='/openai/v1/chat/completions'||options.headers.Authorization!=='Bearer test-groq-key')return json({},401);
  const body=JSON.parse(options.body);
  const {context,question}=JSON.parse(body.messages[1].content);
  if(body.model!=='openai/gpt-oss-20b'||!body.response_format.json_schema.strict||Object.keys(context).join()!=='publicKnowledge')return json({},400);
  if(question==='Cota simulada')return json({},429);
  return json({choices:[{message:{content:JSON.stringify({topic:question.includes('diagnóstico')?'diagnostico':'outro'})}}]});
 }
 if(url.hostname==='api.openai.com'){
  const params=JSON.parse(options.body);
  if(params.text?.format?.name==='outbound_qualification'){
   const input=JSON.parse(params.input);
   if(params.store!==false||!params.text.format.strict||input.some(item=>'email' in item||'phone' in item))return json({},400);
   try{if(JSON.parse(readFileSync(process.env.TEST_PROVIDER_STATE,'utf8')).outboundUnavailable)return json({},429);}catch{}
   return json({output:[{content:[{type:'output_text',text:JSON.stringify({items:input.map(item=>({
    index:item.index,matchReason:'A fonte menciona manutenção industrial.',hypothesis:'Como vocês acompanham os retornos de propostas?',
    role:'Gestor comercial',nextAction:'Propor uma conversa de diagnóstico.',question:'retornos'
   }))})}]}]});
  }
  let chatRateLimited=false;
  try{chatRateLimited=JSON.parse(readFileSync(process.env.TEST_PROVIDER_STATE,'utf8')).chatRateLimited;}catch{}
  if(chatRateLimited&&params.instructions?.includes('Você atende visitantes da AM Consultoria')){
   if(params.stream)return new Response('data: {"type":"response.failed"}\n\n',{headers:{'Content-Type':'text/event-stream'}});
   return json({error:{type:'rate_limit_exceeded'}},429);
  }
  if(params.stream===false&&params.input==='Simule uma interrupção no streaming.'){
   return json({status:'completed',output:[{content:[{type:'output_text',text:'Resposta recuperada da OpenAI.'}]}]});
  }
  if(params.stream){
   if(params.store!==false||!params.instructions.includes('AM Consultoria'))return json({},400);
   if(params.input==='Simule uma interrupção no streaming.')
    return new Response('data: {"type":"response.failed","response":{"error":{"code":"server_error"}}}\n\n',{headers:{'Content-Type':'text/event-stream'}});
   const events=[
    {type:'response.output_text.delta',delta:'A implantação '},
    {type:'response.output_text.delta',delta:'organiza sua rotina. Quer conhecer o diagnóstico?'},
    {type:'response.completed'}
   ];
   return new Response(events.map(event=>'data: '+JSON.stringify(event)).join('\n\n'),{headers:{'Content-Type':'text/event-stream'}});
  }
  const input=JSON.parse(params.input);
  if(input.possibleStages){
   const last=input.history.find(item=>item.kind==='contact');
   if(!last||params.store!==false||'email' in input||'phone' in input)return json({},400);
   return json({output:[{content:[{type:'output_text',text:JSON.stringify({
    summary:last.data.note,next:'Revisar o pedido hoje.',whatsapp:'Olá, vamos revisar o escopo?',email:'Revisão de escopo',stage:'lost'
   })}]}]});
  }
  if(input.criterio)return json({output:[{content:[{type:'output_text',text:'Veja a seleção do CRM.'}]}]});
  if(input.totais){
   if(input.objetivo==='Falha simulada')return json({},503);
   const keys=Object.keys(input.totais).sort().join(',');
   if(params.store!==false||keys!=='concluidas,emAtendimento,empresasAtivas,novas,solicitacoes')return json({},400);
   return json({output:[{content:[{type:'output_text',text:`Revise as solicitações novas (${input.totais.novas}). <script>exemplo</script>`}]}]});
  }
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
