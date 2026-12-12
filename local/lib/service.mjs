import {handleSprint5} from './sprint5.mjs';
import {handlePasswordReset,manageAccount} from './accounts.mjs';

export const demoEmail='admin@pmis.test';
const permissionKeys=['clientes','campanas','contenidos','aprobar','usuarios','asignar','programar'];
export function validDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const [y,m,d]=value.split('-').map(Number);const leap=y%4===0&&(y%100!==0||y%400===0);return y>=1&&m>=1&&m<=12&&d>=1&&d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];}
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export async function hash(p,s=crypto.randomUUID()){let key=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);return s+':'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(s),iterations:100000,hash:'SHA-256'},key,256));}
export function service(db,{allowDemo=true,secureCookie=process.env.COOKIE_SECURE==='true'}={}){
 const cookieSecure=secureCookie?' Secure;':'';
 const q=(sql,...args)=>db.prepare(sql).bind(...args),all=async(sql,...args)=>(await q(sql,...args).all()).results;
 const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
 const log=(action,actor)=>q('INSERT INTO audit VALUES(?,?,?,?)',crypto.randomUUID(),action,actor,new Date().toISOString()).run();
 const required=(d,ks)=>{for(const k of ks)if(d[k]===undefined||String(d[k]).trim()==='')fail('Completa todos los campos obligatorios.');};
 return async function handle(req){try{
 const url=new URL(req.url),parts=url.pathname.split('/').filter(Boolean).slice(2),route=parts[0]||'state',id=parts[1]?decodeURIComponent(parts[1]):undefined,method=req.method;
 const d=method==='POST'||method==='PUT'?await req.json():{};
 const out=(v,status=200,headers={})=>Response.json(v,{status,headers});
 if(!['GET','HEAD'].includes(method)&&req.headers.get('origin')&&req.headers.get('origin')!==url.origin)fail('Origen no permitido.',403);
 if(route==='config'&&method==='GET')return out({allowDemo});
 if(route==='bootstrap'&&method==='POST'){
  if(!allowDemo)fail('La cuenta de demostración está deshabilitada.',404);
  if(await q('SELECT id FROM users LIMIT 1').first())return out({ok:true});
  await db.batch([q('INSERT INTO users VALUES(?,?,?,?,?,1)','admin','Administrador PMIS',demoEmail,await hash('Pmis2026!'),'Administrador'),q('INSERT INTO clients VALUES(?,?,?,?)','client-demo','Estudio Aurora','hola@aurora.test','Diseño y comunicación')]);return out({ok:true});
 }
 const recovery=await handlePasswordReset({route,method,d,q,db,fail,out,hash,demoEmail});
 if(recovery)return recovery;
 if(route==='login'&&method==='POST'){
  required(d,['email','password']);const user=await q('SELECT * FROM users WHERE email=? AND active=1',d.email.toLowerCase().trim()).first();
  if(!user||(!allowDemo&&user.email===demoEmail)||await hash(d.password,user.password.split(':')[0])!==user.password)fail('Correo o contraseña incorrectos.',401);
  const token=crypto.randomUUID()+crypto.randomUUID();await q('INSERT INTO sessions VALUES(?,?,?)',token,user.id,Date.now()+8*3600000).run();
  return out({user:{id:user.id,name:user.name,email:user.email,role:user.role}},200,{'Set-Cookie':`pmis_session=${token}; HttpOnly;${cookieSecure} SameSite=Strict; Path=/; Max-Age=28800`});
 }
 const token=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('pmis_session='))?.slice(13);
 const user=token?await q('SELECT u.id,u.name,u.email,u.role FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>? AND u.active=1',token,Date.now()).first():null;
 if(!user||(!allowDemo&&user.email===demoEmail))fail('Inicia sesión para continuar.',401);
 const roleRows=await all('SELECT * FROM roles ORDER BY system DESC,name');const roleRowsParsed=roleRows.map(r=>({...r,permissions:JSON.parse(r.permissions)}));const assigned=roleRowsParsed.find(r=>r.name===user.role);if(!assigned)fail('Tu rol no está disponible.',401);user.permissions=assigned.permissions;const allowed=p=>user.permissions.includes(p);const roles=roleRows.map(r=>r.name);
 if(route==='logout'&&method==='POST'){await q('DELETE FROM sessions WHERE token=?',token).run();return out({ok:true},200,{'Set-Cookie':`pmis_session=; HttpOnly;${cookieSecure} SameSite=Strict; Path=/; Max-Age=0`});}
 if(route==='state'&&method==='GET')return out({user,clients:await all('SELECT * FROM clients ORDER BY name'),campaigns:await all('SELECT c.*,cl.name AS client FROM campaigns c JOIN clients cl ON cl.id=c.client_id ORDER BY c.created DESC'),contents:await all('SELECT co.*,c.name AS campaign FROM contents co JOIN campaigns c ON c.id=co.campaign_id ORDER BY co.date'),users:allowed('usuarios')?await all('SELECT u.id,u.name,u.email,u.role,u.active,r.requested_at AS recovery_requested FROM users u LEFT JOIN password_resets r ON r.user_id=u.id AND (r.token_hash IS NULL OR r.expires>strftime(\'%s\',\'now\')*1000) ORDER BY u.name'):[],audit:await all('SELECT * FROM audit ORDER BY created DESC LIMIT 8'),roles,roleDefinitions:roleRowsParsed,eligibleMembers:allowed('asignar')?await all('SELECT id,name FROM users WHERE active=1 ORDER BY name'):[]});
 const sprint5=await handleSprint5({route,id,action:parts[2],method,d,url,user,allowed,q,all,db,fail,out,validDate});
 if(sprint5)return sprint5;
 if(route==='roles'){
  if(user.role!=='Administrador')fail('Solo el administrador puede gestionar roles.',403);
  if(method==='GET')return out({roles:roleRowsParsed});
  const existing=id?roleRowsParsed.find(r=>r.name.toLowerCase()===id.toLowerCase()):null;
  if(method==='DELETE'){if(!existing)fail('Rol no encontrado.',404);if(existing.system)fail('Los roles del sistema están protegidos.');if(await q('SELECT id FROM users WHERE role=?',existing.name).first()||await q('SELECT user_id FROM project_members WHERE role=?',existing.name).first())fail('El rol tiene usuarios asignados.',409);await q('DELETE FROM roles WHERE name=?',existing.name).run();await log('Rol eliminado: '+existing.name,user.name);return out({ok:true});}
  if(!['POST','PUT'].includes(method))fail('Operación no disponible.',404);
  required(d,['name']);const name=String(d.name).trim(),description=String(d.description||'').trim();if(name.length>50||description.length>300)fail('El nombre admite 50 caracteres y la descripción 300.');if(!Array.isArray(d.permissions)||d.permissions.some(p=>!permissionKeys.includes(p)))fail('Selecciona permisos válidos.');
  const duplicate=roleRowsParsed.find(r=>r.name.toLowerCase()===name.toLowerCase()&&(!existing||r.name!==existing.name));if(duplicate)fail('Ya existe un rol con ese nombre.',409);
  const permissions=JSON.stringify([...new Set(d.permissions)]);
  if(method==='POST'){await q('INSERT INTO roles VALUES(?,?,?,0)',name,description,permissions).run();await log('Rol creado: '+name,user.name);return out({name,permissions:d.permissions},201);}
  if(!existing)fail('Rol no encontrado.',404);if(existing.system)fail('Los roles del sistema están protegidos.');
  await db.batch([q('UPDATE roles SET name=?,description=?,permissions=? WHERE name=?',name,description,permissions,existing.name),q('UPDATE users SET role=? WHERE role=?',name,existing.name)]);await log('Rol actualizado: '+name,user.name);return out({name,permissions:d.permissions});
 }
 if(route==='users'){
  if(!allowed('usuarios'))fail('No tienes permisos para administrar usuarios.',403);
  if(method==='POST'&&!id){required(d,['name','email','password','role']);if(!roles.includes(d.role)||typeof d.password!=='string'||d.password.length<8||d.password.length>128||typeof d.name!=='string'||d.name.trim().length>120||typeof d.email!=='string'||d.email.length>254||d.email.toLowerCase()===demoEmail||!/^\S+@\S+\.\S+$/.test(d.email))fail('Revisa el correo, el rol y la contraseña (mínimo 8 caracteres).');if(d.role==='Administrador'&&user.role!=='Administrador')fail('Solo el administrador puede asignar ese rol.',403);const uid=crypto.randomUUID();await q('INSERT INTO users VALUES(?,?,?,?,?,1)',uid,d.name.trim(),d.email.toLowerCase().trim(),await hash(d.password),d.role).run();await log('Usuario creado: '+d.name,user.name);return out({id:uid,role:d.role},201);}
  const account=await manageAccount({id,method,d,user,q,db,fail,out,log,roles,demoEmail});
  if(account)return account;
 }
 if(route==='clients'&&method==='POST'&&!id){
  if(!allowed('clientes'))fail('No tienes permiso para gestionar clientes.',403);
  required(d,['name','email','sector']);await q('INSERT INTO clients VALUES(?,?,?,?)',crypto.randomUUID(),d.name,d.email,d.sector).run();await log('Cliente registrado: '+d.name,user.name);return out({ok:true},201);
 }
 if(route==='campaigns'&&['DELETE','PUT','POST'].includes(method)){
  if(!allowed('campanas'))fail('No tienes permiso para gestionar campañas.',403);
  if(method!=='POST'&&(!id||!await q('SELECT id FROM campaigns WHERE id=?',id).first()))fail('Campaña no encontrada.',404);
  if(method==='DELETE'){if((await q('SELECT id FROM contents WHERE campaign_id=?',id).first()))fail('Elimina primero los contenidos asociados.');await q('DELETE FROM campaigns WHERE id=?',id).run();await log('Campaña eliminada',user.name);return out({ok:true});}
  required(d,['name','client_id','start','end','budget','objective']);if(!validDate(d.start)||!validDate(d.end)||d.end<d.start||!Number.isFinite(Number(d.budget))||Number(d.budget)<0)fail('Revisa las fechas y el presupuesto.');
  if(!await q('SELECT id FROM clients WHERE id=?',d.client_id).first())fail('Selecciona un cliente válido.');const status=d.status||'Planificada';if(!['Planificada','En curso','Finalizada'].includes(status))fail('Estado inválido.');
  if(method==='PUT'){await q('UPDATE campaigns SET name=?,client_id=?,start=?,end=?,budget=?,objective=?,status=? WHERE id=?',d.name,d.client_id,d.start,d.end,Number(d.budget),d.objective,status,id).run();await log('Campaña actualizada: '+d.name,user.name);return out({id});}
  const cid=crypto.randomUUID();await q('INSERT INTO campaigns VALUES(?,?,?,?,?,?,?,?,?)',cid,d.name,d.client_id,d.start,d.end,Number(d.budget),d.objective,status,new Date().toISOString()).run();await log('Campaña creada: '+d.name,user.name);return out({id:cid},201);
 }
 if(route==='contents'){
  if(method==='GET'&&id){const content=await q('SELECT * FROM contents WHERE id=?',id).first();if(!content)fail('Contenido no encontrado.',404);return out(content);}
  if(!allowed('contenidos'))fail('No tienes permiso para editar contenidos.',403);
  if(method==='PUT'&&d.title===undefined){if(!id||!await q('SELECT id FROM contents WHERE id=?',id).first())fail('Contenido no encontrado.',404);if(!['Borrador','En revisión','Aprobado'].includes(d.status))fail('Estado inválido.');if((await q('SELECT brief_id FROM contents WHERE id=?',id).first())?.brief_id)fail('Gestiona el estado desde el flujo creativo.');if(d.status==='Aprobado'&&!allowed('aprobar'))fail('La aprobación requiere administrador o ejecutivo.',403);await q('UPDATE contents SET status=? WHERE id=?',d.status,id).run();await log('Estado de contenido: '+d.status,user.name);return out({ok:true});}
  if(!['PUT','POST','DELETE'].includes(method))fail('Operación no disponible.',404);
  if(method!=='POST'&&(!id||!await q('SELECT id FROM contents WHERE id=?',id).first()))fail('Contenido no encontrado.',404);
  if(method==='DELETE'){const r=await q("DELETE FROM contents WHERE id=? AND status='Borrador'",id).run();if(!r.changes)fail('Solo se puede eliminar contenido en borrador.',409);return out({ok:true});}
  if(typeof d.title!=='string'||!d.title.trim()||d.title.trim().length>120||typeof d.channel!=='string'||!d.channel.trim()||d.channel.trim().length>60)fail('Revisa el título y el canal.');
  required(d,['title','campaign_id','date','channel']);if(!validDate(d.date))fail('Selecciona una fecha de publicación válida.');const campaign=await q('SELECT client_id FROM campaigns WHERE id=?',d.campaign_id).first();if(!campaign||(d.client_id&&campaign.client_id!==d.client_id))fail('Campaña inválida.');if(d.brief_id&&!await q('SELECT id FROM briefs WHERE id=? AND campaign_id=?',d.brief_id,d.campaign_id).first())fail('El brief no corresponde a la campaña.');if(method==='PUT'){
   const old=await q('SELECT status FROM contents WHERE id=?',id).first();
   if(old?.status!=='Borrador')fail('Solo se puede editar contenido en borrador.',409);
   const r=await q(`UPDATE contents SET title=?,campaign_id=?,date=?,channel=?,brief_id=?
     WHERE id=? AND status='Borrador' AND NOT EXISTS
     (SELECT 1 FROM contents WHERE campaign_id=? AND date=? AND id<>?)`,
    d.title.trim(),d.campaign_id,d.date,d.channel.trim(),d.brief_id||null,id,d.campaign_id,d.date,id).run();
   if(!r.changes)fail('La fecha ya está ocupada o el estado cambió. Vuelve a cargar el contenido.');
   await log('Contenido actualizado: '+d.title,user.name);return out({ok:true,id});
  }
  const contentId=crypto.randomUUID();
  const r=await q(`INSERT INTO contents (id,title,campaign_id,date,channel,status,brief_id)
    SELECT ?,?,?,?,?,'Borrador',? WHERE NOT EXISTS
    (SELECT 1 FROM contents WHERE campaign_id=? AND date=?)`,
   contentId,d.title.trim(),d.campaign_id,d.date,d.channel.trim(),d.brief_id||null,d.campaign_id,d.date).run();
  if(!r.changes)fail('Ya existe contenido para esa campaña y fecha.');
  await log('Contenido registrado: '+d.title,user.name);return out({ok:true,id:contentId},201);
 }
 fail('Operación no disponible.',404);
 }catch(e){return Response.json({error:e.message.includes('UNIQUE')?'El correo ya está registrado.':e.status?e.message:'No se pudo guardar la información. Revisa los datos e inténtalo de nuevo.'},{status:e.status||400});}};
}
