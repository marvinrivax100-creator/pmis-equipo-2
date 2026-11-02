import {DatabaseSync} from 'node:sqlite';import {createServer} from 'node:http';import {readFileSync,readdirSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {service} from '../lib/service.mjs';import {adapter} from '../db.mjs';
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync('migrations/'+f,'utf8'));const handle=service(adapter(sql));
const server=createServer(async(req,res)=>{const cs=[];for await(const c of req)cs.push(c);const r=await handle(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(cs)}:{})}));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
async function call(path,method='GET',body,cookie){const r=await fetch(base+'/api/pmis/'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
const user=(x={})=>({name:'Usuario de prueba',email:'nuevo@pmis.test',password:'Prueba2026!',role:'Analista',...x});const camp=(x={})=>({name:'Campaña de validación',client_id:'client-demo',start:'2026-11-01',end:'2026-11-30',budget:1500,objective:'Verificar las validaciones del PMIS',...x});let cid;
const cont=(x={})=>({title:'Publicación de prueba',campaign_id:cid,date:'2026-11-10',channel:'Instagram',...x});
await call('bootstrap','POST',{});const admin=(await call('login','POST',{email:'admin@pmis.test',password:'Pmis2026!'})).cookie;let uid=(await call('users','POST',user({email:'analista.sprint2@pmis.test'}),admin)).body.id;let analyst=(await call('login','POST',{email:'analista.sprint2@pmis.test',password:'Prueba2026!'})).cookie;cid=(await call('campaigns','POST',camp(),admin)).body.id;await call('contents','POST',cont(),admin);const contentId=(await call('state','GET',undefined,admin)).body.contents[0].id;
const results=[];function counts(){return Object.fromEntries(['users','campaigns','contents'].map(t=>[t,sql.prepare('SELECT COUNT(*) n FROM '+t).get().n]));}
async function test(id,title,path,method,data,cookie,expected){const start=performance.now(),before=counts();const r=await call(path,method,data,cookie);const after=counts();const unchanged=JSON.stringify(before)===JSON.stringify(after);let request=data?{...data}:undefined;if(request?.password!==undefined)request.password=request.password?'[dato de prueba omitido]':'[vacía]';const row={id,title,method,path:'/api/pmis/'+path,request,auth:cookie?'Sesión de prueba enviada':'Sin sesión',expected,obtained:r.status,response:r.body,before,after,status:r.status===expected&&unchanged?'Aprobada':'Fallida',duration_ms:Math.round(performance.now()-start)};results.push(row);console.log(row.status+' '+id+' HTTP '+r.status+' '+title);}
await test('CP-04','Contraseña incorrecta','login','POST',{email:'admin@pmis.test',password:'incorrecta'},undefined,401);
await test('CP-05','Contenido duplicado en la misma campaña y fecha','contents','POST',cont(),admin,400);
await test('CP-06','Operación administrativa con rol Analista','users','POST',user(),analyst,403);
const tests=[
['N-01','Acceso con correo vacío','login','POST',{email:'',password:'Prueba2026!'},undefined,400],
['N-02','Acceso con contraseña vacía','login','POST',{email:'admin@pmis.test',password:''},undefined,400],
['N-03','Acceso con correo no registrado','login','POST',{email:'ausente@pmis.test',password:'Prueba2026!'},undefined,401],
['N-04','Consultar datos sin sesión','state','GET',undefined,undefined,401],
['N-05','Consultar datos con sesión inexistente','state','GET',undefined,'pmis_session=sesion-inexistente',401]];
for(const t of tests)await test(...t);
await call('users/'+uid,'PUT',{role:'Analista',active:false},admin);
await test('N-06','Inicio de sesión de usuario desactivado','login','POST',{email:'analista.sprint2@pmis.test',password:'Prueba2026!'},undefined,401);
await test('N-07','Reutilizar sesión de usuario desactivado','state','GET',undefined,analyst,401);
let second=(await call('login','POST',{email:'admin@pmis.test',password:'Pmis2026!'})).cookie;await call('logout','POST',{},second);await test('N-08','Reutilizar sesión cerrada','state','GET',undefined,second,401);
for(const t of [
['N-09','Registrar usuario sin nombre','users','POST',user({name:''}),admin,400],
['N-10','Registrar usuario con contraseña vacía','users','POST',user({password:''}),admin,400],
['N-11','Registrar usuario con contraseña corta','users','POST',user({password:'123'}),admin,400],
['N-12','Registrar usuario con correo inválido','users','POST',user({email:'correo-invalido'}),admin,400],
['N-13','Asignar un rol fuera del catálogo','users','POST',user({role:'Rol inexistente'}),admin,400],
['N-14','Registrar un correo duplicado','users','POST',user({email:'admin@pmis.test'}),admin,400],
['N-15','Desactivar la propia cuenta administradora','users/admin','PUT',{role:'Administrador',active:false},admin,400],
['N-16','Campaña con cliente inexistente','campaigns','POST',camp({client_id:'cliente-inexistente'}),admin,400],
['N-17','Campaña con fechas invertidas','campaigns','POST',camp({start:'2026-11-30',end:'2026-11-01'}),admin,400],
['N-18','Campaña con presupuesto negativo','campaigns','POST',camp({budget:-100}),admin,400],
['N-19','Campaña con nombre vacío','campaigns','POST',camp({name:''}),admin,400],
['N-20','Campaña con formato de fecha inválido','campaigns','POST',camp({start:'01/11/2026'}),admin,400],
['N-21','Campaña con fecha inexistente en el calendario','campaigns','POST',camp({start:'2026-02-30',end:'2026-03-10'}),admin,400],
['N-22','Contenido con campaña inexistente','contents','POST',cont({campaign_id:'campaña-inexistente'}),admin,400],
['N-23','Contenido con título vacío','contents','POST',cont({title:'',date:'2026-11-11'}),admin,400],
['N-24','Contenido con estado fuera del catálogo','contents/'+contentId,'PUT',{status:'Estado inexistente'},admin,400],
['N-25','Contenido con fecha inexistente en el calendario','contents','POST',cont({date:'2026-02-30'}),admin,400]])await test(...t);
const out={executed_at:new Date().toISOString(),environment:{node:process.version,service:'Node HTTP /api/pmis',database:'SQLite aislada en memoria con claves foráneas activas',application:'PMIS local React + Node + SQLite',source_sha256:createHash('sha256').update(readFileSync('lib/service.mjs')).digest('hex'),http:'Peticiones HTTP a servidor efímero local; sin mocks'},total:results.length,passed:results.filter(r=>r.status==='Aprobada').length,failed:results.filter(r=>r.status==='Fallida').length,results};writeFileSync('evidence/sprint2/results.json',JSON.stringify(out,null,2));server.close();sql.close();console.log(JSON.stringify({total:out.total,passed:out.passed,failed:out.failed}));
