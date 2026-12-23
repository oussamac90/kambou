// App Store signing through the App Store Connect API, without Xcode's
// cloud-managed signing.
//
//   node tools/ios-signing.mjs <xcode-project-dir> <out-dir>
//
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (API key), IOS_DIST_KEY_FILE
// (PEM private key of the distribution certificate), IOS_DIST_CSR_FILE (a CSR
// made from that key), BUNDLE_PREFIX (default com.kambou.client).
//
// Idempotent. For every app/extension target of the branded project it:
//   1. registers the bundle ID if missing and enables the capabilities its
//      entitlements need (App Groups);
//   2. finds the Apple Distribution certificate matching IOS_DIST_KEY, or
//      creates it from the CSR;
//   3. recreates an App Store profile "Kambou AppStore <bundle id>".
// Writes <out>/dist.cer, <out>/profiles/*.mobileprovision, <out>/signing.json.
// Apple's API cannot attach app groups to an identifier, so when a profile
// lacks a group the entitlements need, it prints what to tick on
// developer.apple.com and exits 2.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [projDir, outDir] = process.argv.slice(2);
if (!projDir || !outDir) { console.error('usage: ios-signing.mjs <project-dir> <out-dir>'); process.exit(64); }
const prefix = process.env.BUNDLE_PREFIX || 'com.kambou.client';

// ---- App Store Connect API -------------------------------------------------
const kid = process.env.ASC_KEY_ID.trim(), iss = process.env.ASC_ISSUER_ID.trim();
const ascKey = crypto.createPrivateKey(process.env.ASC_KEY_P8.replace(/\r/g, '').trim());
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: 'ES256', kid, typ: 'JWT' });
  const b = b64({ iss, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' });
  const s = crypto.sign('sha256', Buffer.from(`${h}.${b}`), { key: ascKey, dsaEncoding: 'ieee-p1363' });
  return `${h}.${b}.${s.toString('base64url')}`;
}
async function api(method, url, body) {
  if (!url.startsWith('http')) url = 'https://api.appstoreconnect.apple.com' + url;
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${jwt()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const why = (j.errors || []).map(e => `${e.code}: ${e.title} - ${e.detail}`).join('; ');
    throw new Error(`${method} ${url.replace(/^https:\/\/[^/]+/, '')} -> HTTP ${r.status} ${why}`);
  }
  return j;
}
async function list(url) {
  let out = [], next = url;
  while (next) { const j = await api('GET', next); out = out.concat(j.data); next = j.links?.next; }
  return out;
}

// ---- Targets from the branded Xcode project --------------------------------
const pbx = fs.readFileSync(path.join(projDir, 'Nextcloud.xcodeproj/project.pbxproj'), 'utf8');
const targets = new Map(); // bundleId -> entitlements path
for (const block of pbx.split('isa = XCBuildConfiguration;').slice(1)) {
  const body = block.slice(0, block.indexOf('name = '));
  const id = (body.match(/PRODUCT_BUNDLE_IDENTIFIER = "?([^";]+)"?;/) || [])[1];
  const ent = (body.match(/CODE_SIGN_ENTITLEMENTS = "?([^";]+)"?;/) || [])[1];
  if (id && (id === prefix || id.startsWith(prefix + '.')) && ent)
    targets.set(id, ent.replace('$(SRCROOT)', projDir).replace(/\/\//g, '/'));
}
if (!targets.size) throw new Error(`no ${prefix} targets found in the project`);

const needs = new Map(); // bundleId -> { groups, push }
for (const [id, ent] of targets) {
  const xml = fs.readFileSync(ent, 'utf8');
  const arr = xml.match(/<key>com\.apple\.security\.application-groups<\/key>\s*<array>([\s\S]*?)<\/array>/);
  needs.set(id, {
    groups: arr ? [...arr[1].matchAll(/<string>([^<]+)<\/string>/g)].map(m => m[1]) : [],
    push: /<key>aps-environment<\/key>/.test(xml),
  });
}

// ---- 1. Bundle IDs and capabilities ----------------------------------------
const registered = await list('/v1/bundleIds?limit=200&filter[platform]=IOS');
const bundleRes = new Map();
for (const id of [...targets.keys()].sort()) {
  let b = registered.find(x => x.attributes.identifier === id);
  if (!b) {
    const name = ('Kambou ' + id.slice(prefix.length).replace(/[^A-Za-z0-9]+/g, ' ')).trim();
    b = (await api('POST', '/v1/bundleIds', {
      data: { type: 'bundleIds', attributes: { identifier: id, name, platform: 'IOS' } },
    })).data;
    console.log(`registered ${id}`);
  }
  bundleRes.set(id, b);
  const caps = (await list(`/v1/bundleIds/${b.id}/bundleIdCapabilities`)).map(c => c.attributes.capabilityType);
  const want = [];
  if (needs.get(id).groups.length) want.push('APP_GROUPS');
  if (needs.get(id).push) want.push('PUSH_NOTIFICATIONS');
  for (const cap of want.filter(c => !caps.includes(c))) {
    await api('POST', '/v1/bundleIdCapabilities', {
      data: {
        type: 'bundleIdCapabilities', attributes: { capabilityType: cap },
        relationships: { bundleId: { data: { type: 'bundleIds', id: b.id } } },
      },
    });
    console.log(`enabled ${cap} on ${id}`);
  }
}

// ---- 2. Distribution certificate --------------------------------------------
const distKey = crypto.createPrivateKey(fs.readFileSync(process.env.IOS_DIST_KEY_FILE, 'utf8'));
const ourSpki = crypto.createPublicKey(distKey).export({ type: 'spki', format: 'der' });
const certs = await list('/v1/certificates?limit=200');
let cert = certs.find(c => {
  if (!['DISTRIBUTION', 'IOS_DISTRIBUTION'].includes(c.attributes.certificateType)) return false;
  try {
    const x = new crypto.X509Certificate(Buffer.from(c.attributes.certificateContent, 'base64'));
    return x.publicKey.export({ type: 'spki', format: 'der' }).equals(ourSpki);
  } catch { return false; }
});
if (!cert) {
  const csr = fs.readFileSync(process.env.IOS_DIST_CSR_FILE, 'utf8');
  cert = (await api('POST', '/v1/certificates', {
    data: { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent: csr } },
  })).data;
  console.log('created the Apple Distribution certificate');
} else {
  console.log(`using the existing Apple Distribution certificate (expires ${cert.attributes.expirationDate.slice(0, 10)})`);
}
fs.mkdirSync(path.join(outDir, 'profiles'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'dist.cer'), Buffer.from(cert.attributes.certificateContent, 'base64'));

// ---- 3. App Store profiles ----------------------------------------------------
const signing = {}, missing = [];
for (const [id, b] of bundleRes) {
  const name = `Kambou AppStore ${id}`;
  // Recreate: a profile snapshots the identifier's capabilities and groups.
  for (const old of await list(`/v1/profiles?limit=200&filter[name]=${encodeURIComponent(name)}`))
    if (old.attributes.name === name) await api('DELETE', `/v1/profiles/${old.id}`);
  const prof = (await api('POST', '/v1/profiles', {
    data: {
      type: 'profiles', attributes: { name, profileType: 'IOS_APP_STORE' },
      relationships: {
        bundleId: { data: { type: 'bundleIds', id: b.id } },
        certificates: { data: [{ type: 'certificates', id: cert.id }] },
      },
    },
  })).data;
  const content = Buffer.from(prof.attributes.profileContent, 'base64');
  fs.writeFileSync(path.join(outDir, 'profiles', `${prof.attributes.uuid}.mobileprovision`), content);
  signing[id] = { name, uuid: prof.attributes.uuid };
  const xml = content.toString('latin1');
  const arr = xml.match(/<key>com\.apple\.security\.application-groups<\/key>\s*<array>([\s\S]*?)<\/array>/);
  const have = arr ? [...arr[1].matchAll(/<string>([^<]+)<\/string>/g)].map(m => m[1]) : [];
  const lack = needs.get(id).groups.filter(g => !have.includes(g));
  if (lack.length) missing.push([id, lack]);
  console.log(`profile ${name}${lack.length ? '  (missing app groups: ' + lack.join(', ') + ')' : ''}`);
}
fs.writeFileSync(path.join(outDir, 'signing.json'), JSON.stringify(signing, null, 2));

if (missing.length) {
  const groups = [...new Set(missing.flatMap(([, g]) => g))];
  console.log('::error::Some identifiers are not linked to their app groups yet (Apple\'s API cannot do this).');
  console.log('One-time fix on developer.apple.com > Certificates, Identifiers & Profiles:');
  console.log(`  1. Identifiers > App Groups: create ${groups.join(' and ')} if they don't exist.`);
  console.log('  2. Identifiers > App IDs: for each identifier below, open it, click "Edit" (or Configure) next to');
  console.log('     App Groups, tick the groups listed, Continue, Save:');
  for (const [id, g] of missing) console.log(`       ${id}: ${g.join(', ')}`);
  console.log('  3. Re-run the release workflow (profiles are recreated on every run).');
  process.exit(2);
}
console.log(`signing ready for ${Object.keys(signing).length} targets`);
