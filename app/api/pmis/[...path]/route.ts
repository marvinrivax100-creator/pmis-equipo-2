import {env} from 'cloudflare:workers';
// @ts-ignore - Shared JavaScript service is tested independently against SQLite.
import {service} from '../../../../lib/service.mjs';
const run=(req:Request)=>service(env.DB)(req);
export const GET=run;export const POST=run;export const PUT=run;export const DELETE=run;
