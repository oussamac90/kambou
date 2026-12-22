// Checks the App Store Connect API key secrets without printing them.
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8. Exits non-zero with a clear message.
import crypto from 'node:crypto';

const id = (process.env.ASC_KEY_ID || '').trim();
const iss = (process.env.ASC_ISSUER_ID || '').trim();
const p8 = (process.env.ASC_KEY_P8 || '').replace(/\r/g, '').trim();
const problems = [];
if (!/^[A-Z0-9]{10}$/.test(id)) problems.push(`ASC_KEY_ID should be 10 uppercase letters/digits (got ${id.length} chars)`);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(iss)) problems.push(`ASC_ISSUER_ID should be a UUID like 69a6de7x-xxxx-... (got ${iss.length} chars)`);
if (!p8.startsWith('-----BEGIN PRIVATE KEY-----') || !p8.endsWith('-----END PRIVATE KEY-----'))
  problems.push('ASC_KEY_P8 should be the whole AuthKey_XXXX.p8 file, including the BEGIN/END PRIVATE KEY lines');
let key;
try { key = crypto.createPrivateKey(p8); } catch (e) { problems.push('ASC_KEY_P8 is not a readable private key: ' + e.message); }
if (problems.length) { problems.forEach(p => console.log('::error::' + p)); process.exit(1); }

// Write a normalized copy (LF line endings, trailing newline) for xcodebuild.
if (process.env.ASC_KEY_OUT) {
  const fs = await import('node:fs');
  fs.writeFileSync(process.env.ASC_KEY_OUT, p8 + '\n', { mode: 0o600 });
}
const raw = process.env.ASC_KEY_P8 || '';
if (raw.includes('\r')) console.log('::warning::ASC_KEY_P8 has Windows line endings (normalized for this build).');
if (raw !== raw.trim()) console.log('::warning::ASC_KEY_P8 has leading/trailing whitespace (normalized for this build).');
if (process.env.ASC_KEY_ID !== id || process.env.ASC_ISSUER_ID !== iss) console.log('::warning::ASC_KEY_ID or ASC_ISSUER_ID has surrounding whitespace (trimmed for this build).');
if (process.env.GITHUB_ENV) {
  const fs = await import('node:fs');
  fs.appendFileSync(process.env.GITHUB_ENV, `ASC_KEY_ID_CLEAN=${id}\nASC_ISSUER_ID_CLEAN=${iss}\n`);
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = b64({ alg: 'ES256', kid: id, typ: 'JWT' });
const body = b64({ iss, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' });
const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
let res;
try {
  res = await fetch('https://api.appstoreconnect.apple.com/v1/bundleIds?limit=200', {
  headers: { Authorization: `Bearer ${head}.${body}.${sig}` },
  });
} catch (e) { console.log('::error::Could not reach App Store Connect: ' + (e.cause?.code || e.message)); process.exit(1); }
const json = await res.json().catch(() => ({}));
if (!res.ok) {
  for (const e of json.errors || []) console.log(`::error::App Store Connect API ${res.status}: ${e.code} - ${e.title}: ${e.detail}`);
  if (res.status === 401) console.log('::error::Apple rejects the key: check that ASC_KEY_ID matches the .p8 file, that ASC_ISSUER_ID is the Issuer ID shown above the Team Keys list (not a key ID), that the key is a Team key (not an Individual key) and has not been revoked.');
  process.exit(1);
}
const teamSecret = (process.env.APPLE_TEAM_ID || '').trim();
const seeds = [...new Set((json.data || []).map(b => b.attributes.seedId).filter(Boolean))];
if (teamSecret && seeds.length) {
  if (seeds.includes(teamSecret)) console.log('APPLE_TEAM_ID matches the team that owns this API key.');
  else {
    const mask = t => t.slice(0, 2) + '******' + t.slice(-2);
    console.log(`::error::APPLE_TEAM_ID (${mask(teamSecret)}) is not the team that owns this API key (${seeds.map(mask).join(', ')}). Use the Team ID of the same team the key was created in (developer.apple.com > Membership details).`);
    process.exit(1);
  }
}
const ids = (json.data || []).map(b => b.attributes.identifier).filter(x => x.startsWith('com.kambou'));
// Role probes: certificates need provisioning access; users list needs Admin.
for (const [path, what] of [['/v1/certificates?limit=1', 'certificates (provisioning access)'], ['/v1/users?limit=1', 'users (Admin role)']]) {
  const r = await fetch('https://api.appstoreconnect.apple.com' + path, { headers: { Authorization: `Bearer ${head}.${body}.${sig}` } });
  console.log(`Key can read ${what}: ${r.ok ? 'yes' : 'no (HTTP ' + r.status + ')'}`);
}
console.log(`App Store Connect API key OK. Registered Kambou bundle IDs: ${ids.length ? ids.join(', ') : 'none yet'}`);
