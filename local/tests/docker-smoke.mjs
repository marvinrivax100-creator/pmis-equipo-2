import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import assert from 'node:assert/strict';const mode=process.argv[2]||'prepare',base='http://127.0.0.1:3000/api/pmis/';let cookie;
for(let i=0;i<30;i++){try{await fetch(base+'state');break}catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,500));}}
async function call(path,method='GET',body){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
await call('bootstrap','POST',{});let login=await call('login','POST',{email:'admin@pmis.test',password:'Pmis2026!'});assert.equal(login.status,200);cookie=login.cookie;let evidence={executed_at:new Date().toISOString(),mode,login:login.status};mkdirSync('evidence/sprint2',{recursive:true});
if(mode==='prepare'){const name='Rol persistente CI';let role=await call('roles','POST',{name,description:'Prueba de volumen Docker',permissions:['campanas']});assert.equal(role.status,201);let c=await call('campaigns','POST',{name:'Campaña persistente Docker',client_id:'client-demo',start:'2026-11-01',end:'2026-11-30',budget:500,objective:'Comprobar persistencia del volumen'});assert.equal(c.status,201);let bad=await call('contents','POST',{title:'Fecha inválida',campaign_id:c.body.id,date:'2026-02-30',channel:'Web'});assert.equal(bad.status,400);writeFileSync('evidence/sprint2/docker-state.json',JSON.stringify({id:c.body.id,role:name}));Object.assign(evidence,{rol:role.status,campana:c.status,fecha_invalida:bad.status});}else{const saved=JSON.parse(readFileSync('evidence/sprint2/docker-state.json'));const state=await call('state');assert.equal(state.status,200);assert(state.body.campaigns.some(c=>c.id===saved.id));assert(state.body.roles.includes(saved.role));Object.assign(evidence,{estado:state.status,campana_conservada:true,rol_conservado:true});}
if (mode === 'prepare') {
  const report = await call('reportes', 'POST', {});
  assert.equal(report.status, 201);
  const path = base + 'reportes/' + report.body.id + '/pdf';
  assert.equal((await fetch(path)).status, 401);
  const pdf = await fetch(path, { headers: { cookie } });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.match(pdf.headers.get('content-disposition'), /^attachment; filename="pruebas-esit-[a-f0-9]{8}\.pdf"$/);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  const preview = await fetch(path + '?vista=1', { headers: { cookie } });
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('content-disposition'), /^inline; filename="pruebas-esit-/);
  assert.equal(Buffer.from(await preview.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  evidence.pdf = true;
}
writeFileSync('evidence/sprint2/docker-'+mode+'.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
