import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {loginView} from '../view.js';

test('formulário preserva a rota de login, recuperação e proteção contra requisições forjadas',()=>{
 const html=loginView('token-teste','<script>erro</script>');
 assert.match(html,/<form class="login-form" method="post" action="\/entrar">/);
 assert.match(html,/name="_csrf" value="token-teste"/);
 assert.match(html,/name="email" type="email" autocomplete="username"/);
 assert.match(html,/name="password" type="password" autocomplete="current-password"/);
 assert.match(html,/href="\/recuperar"/);
 assert.match(html,/&lt;script&gt;erro&lt;\/script&gt;/);
});
test('respeita movimento reduzido e permite pausar a cena e mostrar a senha',()=>{
 const control=()=>({hidden:true,attributes:{},setAttribute(key,value){this.attributes[key]=value;},addEventListener(type,fn){this[type]=fn;}});
 const motion=control(),toggle=control(),password={type:'password'};
 const nodes={'[data-motion-toggle]':motion,'[data-password-toggle]':toggle,'#login-password':password};
 const stage={dataset:{},querySelector:key=>nodes[key]};
 const script=readFileSync(new URL('../public/login.js',import.meta.url),'utf8');
 runInNewContext(script,{document:{querySelector:()=>stage},window:{matchMedia:()=>({matches:true,addEventListener(){}})}});
 assert.equal(stage.dataset.motionPaused,'true');
 assert.equal(motion.hidden,false);
 motion.click();
 assert.equal(stage.dataset.motionPaused,'false');
 toggle.click();
 assert.equal(password.type,'text');
 assert.equal(toggle.attributes['aria-label'],'Ocultar senha');
 toggle.click();
 assert.equal(password.type,'password');
});
