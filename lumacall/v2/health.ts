import { databaseReady, db } from "./database";
export const runtime="nodejs";
export async function GET() {
  const headers={"cache-control":"no-store"};
  if(!databaseReady())return Response.json({status:"unavailable"},{status:503,headers});
  try{await db("SELECT 1");return Response.json({status:"ok"},{headers});}
  catch{return Response.json({status:"unavailable"},{status:503,headers});}
}
