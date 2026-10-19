const cookieSecure=process.env.COOKIE_SECURE==='true'?' Secure;':'';
const roles=['Administrador','Ejecutivo','Creativo','Analista'];
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export async function hash(p,s=crypto.randomUUID()){let key=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);return s+':'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(s),iterations:100000,hash:'SHA-256'},key,256));}
export function service(db){
 const q=(sql,...args)=>db.prepare(sql).bind(...args),all=async(sql,...args)=>(await q(sql,...args).all()).results;
 const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
 const log=(action,actor)=>q('INSERT INTO audit VALUES(?,?,?,?)',crypto.randomUUID(),action,actor,new Date().toISOString()).run();
 const required=(d,ks)=>{for(const k of ks)if(d[k]===undefined||String(d[k]).trim()==='')fail('Completa todos los campos obligatorios.');};
 return async function handle(req){try{
 const url=new URL(req.url),parts=url.pathname.split('/').filter(Boolean).slice(2),route=parts[0]||'state',id=parts[1],method=req.method;
 const d=method==='POST'||method==='PUT'?await req.json():{};
 const out=(v,status=200,headers={})=>Response.json(v,{status,headers});
 if(route==='bootstrap'&&method==='POST'){
  if(await q('SELECT id FROM users LIMIT 1').first())return out({ok:true});
  await db.batch([q('INSERT INTO users VALUES(?,?,?,?,?,1)','admin','Administrador PMIS','admin@pmis.test',await hash('Pmis2026!'),'Administrador'),q('INSERT INTO clients VALUES(?,?,?,?)','client-demo','Estudio Aurora','hola@aurora.test','Diseño y comunicación')]);return out({ok:true});
 }
 if(route==='login'&&method==='POST'){
  required(d,['email','password']);const user=await q('SELECT * FROM users WHERE email=? AND active=1',d.email.toLowerCase().trim()).first();
  if(!user||await hash(d.password,user.password.split(':')[0])!==user.password)fail('Correo o contraseña incorrectos.',401);
  const token=crypto.randomUUID()+crypto.randomUUID();await q('INSERT INTO sessions VALUES(?,?,?)',token,user.id,Date.now()+8*3600000).run();
  return out({user:{id:user.id,name:user.name,email:user.email,role:user.role}},200,{'Set-Cookie':`pmis_session=${token}; HttpOnly;${cookieSecure} SameSite=Strict; Path=/; Max-Age=28800`});
 }
 const token=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('pmis_session='))?.slice(13);
 const user=token?await q('SELECT u.id,u.name,u.email,u.role FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>? AND u.active=1',token,Date.now()).first():null;
 if(!user)fail('Inicia sesión para continuar.',401);
 if(method!=='GET'&&req.headers.get('origin')&&req.headers.get('origin')!==url.origin)fail('Origen no permitido.',403);
 if(route==='logout'){await q('DELETE FROM sessions WHERE token=?',token).run();return out({ok:true},200,{'Set-Cookie':`pmis_session=; HttpOnly;${cookieSecure} SameSite=Strict; Path=/; Max-Age=0`});}
 if(route==='state')return out({user,clients:await all('SELECT * FROM clients ORDER BY name'),campaigns:await all('SELECT c.*,cl.name AS client FROM campaigns c JOIN clients cl ON cl.id=c.client_id ORDER BY c.created DESC'),contents:await all('SELECT co.*,c.name AS campaign FROM contents co JOIN campaigns c ON c.id=co.campaign_id ORDER BY co.date'),users:user.role==='Administrador'?await all('SELECT id,name,email,role,active FROM users ORDER BY name'):[],audit:await all('SELECT * FROM audit ORDER BY created DESC LIMIT 8'),roles});
 if(route==='users'){
  if(user.role!=='Administrador')fail('No tienes permisos para administrar usuarios.',403);
  if(method==='POST'){required(d,['name','email','password','role']);if(!roles.includes(d.role)||d.password.length<8||!/^\S+@\S+\.\S+$/.test(d.email))fail('Revisa el correo, el rol y la contraseña (mínimo 8 caracteres).');const uid=crypto.randomUUID();await q('INSERT INTO users VALUES(?,?,?,?,?,1)',uid,d.name.trim(),d.email.toLowerCase().trim(),await hash(d.password),d.role).run();await log('Usuario creado: '+d.name,user.name);return out({id:uid,role:d.role},201);}
  if(method==='PUT'){if(id===user.id)fail('No puedes desactivar ni cambiar tu propio rol.');if(!roles.includes(d.role))fail('Rol inválido.');await q('UPDATE users SET role=?,active=? WHERE id=?',d.role,d.active?1:0,id).run();await log('Permisos de usuario actualizados',user.name);return out({ok:true});}
 }
 if(route==='clients'){
  if(!['Administrador','Ejecutivo'].includes(user.role))fail('No tienes permiso para gestionar clientes.',403);
  required(d,['name','email','sector']);await q('INSERT INTO clients VALUES(?,?,?,?)',crypto.randomUUID(),d.name,d.email,d.sector).run();await log('Cliente registrado: '+d.name,user.name);return out({ok:true},201);
 }
 if(route==='campaigns'){
  if(!['Administrador','Ejecutivo'].includes(user.role))fail('No tienes permiso para gestionar campañas.',403);
  if(method==='DELETE'){if((await q('SELECT id FROM contents WHERE campaign_id=?',id).first()))fail('Elimina primero los contenidos asociados.');await q('DELETE FROM campaigns WHERE id=?',id).run();await log('Campaña eliminada',user.name);return out({ok:true});}
  required(d,['name','client_id','start','end','budget','objective']);if(!/^\d{4}-\d{2}-\d{2}$/.test(d.start)||!/^\d{4}-\d{2}-\d{2}$/.test(d.end)||d.end<d.start||!Number.isFinite(Number(d.budget))||Number(d.budget)<0)fail('Revisa las fechas y el presupuesto.');
  if(!await q('SELECT id FROM clients WHERE id=?',d.client_id).first())fail('Selecciona un cliente válido.');const status=d.status||'Planificada';if(!['Planificada','En curso','Finalizada'].includes(status))fail('Estado inválido.');
  if(method==='PUT'){await q('UPDATE campaigns SET name=?,client_id=?,start=?,end=?,budget=?,objective=?,status=? WHERE id=?',d.name,d.client_id,d.start,d.end,Number(d.budget),d.objective,status,id).run();await log('Campaña actualizada: '+d.name,user.name);return out({id});}
  const cid=crypto.randomUUID();await q('INSERT INTO campaigns VALUES(?,?,?,?,?,?,?,?,?)',cid,d.name,d.client_id,d.start,d.end,Number(d.budget),d.objective,status,new Date().toISOString()).run();await log('Campaña creada: '+d.name,user.name);return out({id:cid},201);
 }
 if(route==='contents'){
  if(!['Administrador','Ejecutivo','Creativo'].includes(user.role))fail('No tienes permiso para editar contenidos.',403);
  if(method==='PUT'){if(!['Borrador','En revisión','Aprobado'].includes(d.status))fail('Estado inválido.');if(d.status==='Aprobado'&&user.role==='Creativo')fail('La aprobación requiere administrador o ejecutivo.',403);await q('UPDATE contents SET status=? WHERE id=?',d.status,id).run();await log('Estado de contenido: '+d.status,user.name);return out({ok:true});}
  required(d,['title','campaign_id','date','channel']);if(!await q('SELECT id FROM campaigns WHERE id=?',d.campaign_id).first())fail('Campaña inválida.');if(await q('SELECT id FROM contents WHERE campaign_id=? AND date=?',d.campaign_id,d.date).first())fail('Ya existe contenido para esa campaña y fecha.');await q('INSERT INTO contents VALUES(?,?,?,?,?,?)',crypto.randomUUID(),d.title,d.campaign_id,d.date,d.channel,'Borrador').run();await log('Contenido registrado: '+d.title,user.name);return out({ok:true},201);
 }
 fail('Operación no disponible.',404);
 }catch(e){return Response.json({error:e.message.includes('UNIQUE')?'El correo ya está registrado.':e.status?e.message:'No se pudo guardar la información. Revisa los datos e inténtalo de nuevo.'},{status:e.status||400});}};
}
