const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const code=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("shared rate limiter uses atomic conditional upsert and hashed identifier",()=>{
 const s=code("v2/shared-rate-limit.ts");
 assert.match(s,/createHash\("sha256"\)/);
 assert.match(s,/ON CONFLICT\(bucket_hash\) DO UPDATE/);
 assert.match(s,/lc_rate_limits\.hits<\$2::integer RETURNING hits/);
 assert.match(s,/scope\+":user:"\+identity/);
 assert.match(s,/503/);
 assert.match(code("migrations/004_security_foundation.sql"),/bucket_hash text PRIMARY KEY/);
});
test("login uses independently limited account and IP buckets; existing logins remain compatible",()=>{
 const s=code("v2/auth-route.ts");
 assert.match(s,/limitRequest\(request,"v2-auth",12\)/);
 assert.match(s,/consumeLimit\("auth:account:"\+normalized.key,8,300_000\)/);
 assert.match(s,/secret.length<4/);
 assert.match(s,/secret.length<12/);
});
test("password replacement, session revocation and rotation perform one statement",()=>{
 const s=code("v3/security-route.ts");
 assert.match(s,/WITH changed AS \(UPDATE v2_users/);
 assert.match(s,/secret_hash=\$3/);
 assert.match(s,/removed AS \(DELETE FROM v2_sessions/);
 assert.match(s,/UPDATE v2_sessions SET token_hash=\$5/);
 assert.match(s,/b.current.length>200/);
 assert.match(s,/store.set\(COOKIE_NAME,newToken/);
});
test("reaction changes enforce current channel permission in writing SQL",()=>{
 const s=code("v3/messages-route.ts");
 assert.match(s,/WITH permitted AS/);
 assert.match(s,/v3_can_read_channel\(c.id,\$2::uuid\)/);
 assert.match(s,/DELETE FROM v3_reactions WHERE message_id IN \(SELECT id FROM permitted\)/);
 assert.match(s,/INSERT INTO v3_reactions.*FROM permitted/);
});
test("all v3 mutation guards are awaited",()=>{
 for(const p of fs.readdirSync(path.join(__dirname,"../v3")).filter(p=>p.endsWith("-route.ts"))){
  assert.doesNotMatch(code("v3/"+p),/=mutation\(/,p);
 }
});
test("security headers preserve WebRTC permission and block framing",()=>{
 const s=code("next-config-hardening.ts");
 assert.match(s,/X-Content-Type-Options/);
 assert.match(s,/X-Frame-Options.*DENY/);
 assert.match(s,/microphone=\(self\)/);
 assert.match(s,/frame-ancestors 'none'/);
 assert.match(s,/Content-Security-Policy-Report-Only/);
});
test("health probes the actual database instead of reporting configuration alone",()=>{
 const s=code("v2/health.ts");
 assert.match(s,/await db\("SELECT 1"\)/);
 assert.match(s,/status:503/);
});
test("voice status derives from actual room state; joining is not connected",()=>{
 const voice=code("v2/voice.tsx"),app=code("v2/nova-app.tsx");
 assert.match(voice,/onConnectionChange\(connection\)/);
 assert.match(app,/setVoiceConnection\(ConnectionState.Connecting\)/);
 assert.match(app,/voiceConnection===ConnectionState.Connected\?"Voz conectada"/);
});
test("preview voice tokens and moderation are isolated from production room names",()=>{
 for(const p of ["voice-route.ts","channels-route.ts","roles-route.ts","moderation-route.ts"]){
  assert.match(code("v3/"+p),/VERCEL_ENV==="preview"\?"v3-preview-":"v3-"/);
 }
 assert.match(code("v3/voice-route.ts"),/canPublishData:false/);
});
test("channel and category changes recheck authorization in the SQL that writes",()=>{
 for(const p of ["channels-route.ts","categories-route.ts"]){
  const s=code("v3/"+p);
  assert.match(s,/INSERT INTO v3_.*SELECT .*v3_user_permission/);
  assert.match(s,/UPDATE v3_.*v3_user_permission/);
  assert.match(s,/v3_user_permission\(server_id/);
 }
});

test("sidebar distinguishes signal reconnection and disconnection",()=>{
 const s=code("v2/nova-app.tsx");
 assert.match(s,/ConnectionState.SignalReconnecting\?"Reconectando…"/);
 assert.match(s,/ConnectionState.Disconnected\?"Desconectado"/);
 assert.match(code("v2-enable-home.js"),/LunaCall 4\.0 \| Seu ponto de encontro/);
});
