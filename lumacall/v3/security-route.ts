import { createHash,randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/v2/database";
import { getUser,verifySecret,secretHash,asJson,verifyOrigin,COOKIE_NAME } from "@/lib/v2/auth";
import { limitRequest } from "@/lib/v2/shared-rate-limit";
export const runtime="nodejs";
export async function POST(request:Request){
 if(!verifyOrigin(request))return asJson("Origem inválida.",403);

 try{
  const user=await getUser();if(!user)return asJson("Entre na conta.",401);
  const limited=await limitRequest(request,"security",8,user.id);if(limited)return limited;
  const b=await request.json() as Record<string,unknown>;
  if(b.action!=="change-secret"||typeof b.current!=="string"||typeof b.next!=="string"||b.current.length>200||b.next.length<12||b.next.length>200)return asJson("O novo código deve ter no mínimo 12 caracteres.");
  const rows=await db<{secret_hash:string}>("SELECT secret_hash FROM v2_users WHERE id=$1",[user.id]);
  if(!rows[0]||!(await verifySecret(b.current,rows[0].secret_hash)))return asJson("Código atual incorreto.",401);
  const nextHash=await secretHash(b.next);
  const store=await cookies(),currentToken=store.get(COOKIE_NAME)?.value;
  if(!currentToken)return asJson("Entre na conta.",401);
  const sessionHash=createHash("sha256").update(currentToken).digest("hex");
  const newToken=randomBytes(32).toString("base64url"),newSessionHash=createHash("sha256").update(newToken).digest("hex");
  const changed=await db(
    "WITH changed AS (UPDATE v2_users SET secret_hash=$1 WHERE id=$2 AND secret_hash=$3 "+
    "AND EXISTS(SELECT 1 FROM v2_sessions WHERE token_hash=$4 AND user_id=$2 AND expires_at>now()) RETURNING id), "+
    "removed AS (DELETE FROM v2_sessions WHERE user_id IN (SELECT id FROM changed) AND token_hash<>$4) "+
    "UPDATE v2_sessions SET token_hash=$5 WHERE token_hash=$4 AND user_id IN (SELECT id FROM changed) RETURNING user_id",
    [nextHash,user.id,rows[0].secret_hash,sessionHash,newSessionHash]);
  if(!changed.length)return asJson("A sessão mudou. Entre novamente.",409);
  store.set(COOKIE_NAME,newToken,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:60*60*24*30});
  return Response.json({ok:true});
 }catch{return asJson("Não foi possível alterar o código secreto.",503);}
}
