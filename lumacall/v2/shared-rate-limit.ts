import { createHash } from "node:crypto";
import { db } from "./database";
import { asJson } from "./auth";
import { requestIp } from "@/lib/rate-limit";

// Atomic counter shared by every serverless instance. Store hashes, not raw identifiers.
export async function consumeLimit(key:string, limit:number, windowMs=60_000):Promise<boolean>{
  const hash=createHash("sha256").update(key).digest("hex");
  const rows=await db<{hits:number}>(
    "INSERT INTO lc_rate_limits(bucket_hash,hits,expires_at) VALUES($1,1,now()+($3::integer*interval '1 millisecond')) "+
    "ON CONFLICT(bucket_hash) DO UPDATE SET hits=CASE WHEN lc_rate_limits.expires_at<=now() THEN 1 ELSE lc_rate_limits.hits+1 END, "+
    "expires_at=CASE WHEN lc_rate_limits.expires_at<=now() THEN excluded.expires_at ELSE lc_rate_limits.expires_at END "+
    "WHERE lc_rate_limits.expires_at<=now() OR lc_rate_limits.hits<$2::integer RETURNING hits",
    [hash,limit,windowMs]);
  return rows.length===1;
}
export async function limitRequest(request:Request,scope:string,limit:number,identity?:string):Promise<Response|null>{
  try{
    if(!await consumeLimit(scope+":ip:"+requestIp(request.headers),limit))return asJson("Muitas tentativas. Aguarde um momento.",429);
    if(identity&&!await consumeLimit(scope+":user:"+identity,limit))return asJson("Muitas tentativas. Aguarde um momento.",429);
    // Amortized, bounded cleanup. Expiry is always checked even if cleanup fails.
    if(Math.random()<0.01)await db("DELETE FROM lc_rate_limits WHERE bucket_hash IN (SELECT bucket_hash FROM lc_rate_limits WHERE expires_at<now()-interval '1 day' LIMIT 500)").catch(()=>undefined);
    return null;
  }catch{return asJson("Proteção temporariamente indisponível. Tente novamente.",503);}
}
