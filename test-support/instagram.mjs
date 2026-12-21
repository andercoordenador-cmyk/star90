const original=globalThis.fetch;
globalThis.fetch=async (resource,init)=>{
 const url=new URL(resource);
 if(url.hostname==='star90-test.trycloudflare.com'&&init?.headers?.['X-API-Key']==='owa_k1_'+'a'.repeat(64)&&init.redirect==='error')return Response.json({id:url.pathname.split('/').at(-1),status:'ready'});
 if(url.hostname==='api.instagram.com'&&url.pathname==='/oauth/access_token'){
  const form=init?.body;
  if(form?.get('code')!=='test-code'||form.get('client_secret')!=='test-instagram-secret')return new Response('',{status:400});
  return Response.json({access_token:'short-test-token'});
 }
 if(url.hostname!=='graph.instagram.com')return original(resource,init);
 if(url.pathname==='/access_token'&&url.searchParams.get('access_token')==='short-test-token')
  return Response.json({access_token:'long-test-token',expires_in:5184000});
 if(init?.headers?.Authorization!=='Bearer long-test-token')return new Response('',{status:401});
 if(url.pathname.endsWith('/me'))return Response.json({user_id:'8462751',username:'instagram_test_company'});
 if(url.pathname.endsWith('/8462751/subscribed_apps')&&JSON.parse(init.body).subscribed_fields==='messages')
  return Response.json({success:true});
 if(url.pathname.endsWith('/8462751/messages')&&JSON.parse(init.body).recipient.id==='623123')
  return Response.json({message_id:'instagram-test-out'});
 return new Response('',{status:404});
};
