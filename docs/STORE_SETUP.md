# Store setup: the one-time steps only a human can do

Once these are done, the **Kambou release** workflow (Actions tab → *Kambou release*
→ *Run workflow*) builds, signs and uploads both apps with no further manual work.
Every secret goes in **GitHub → repo Settings → Secrets and variables → Actions →
New repository secret**. Never paste them in a chat or commit them.

| Secret | Where it comes from |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Provided by Claude (`kambou-android-secrets.txt`) |
| `ANDROID_KEYSTORE_PASSWORD` | same file |
| `ANDROID_KEY_ALIAS` | same file (`kambou-upload`) |
| `ANDROID_KEY_PASSWORD` | same file |
| `PLAY_SERVICE_ACCOUNT_JSON` | Google Cloud, step A5 |
| `APPLE_TEAM_ID` | Apple Developer, step B2 |
| `ASC_KEY_ID` | App Store Connect, step B3 |
| `ASC_ISSUER_ID` | App Store Connect, step B3 |
| `ASC_KEY_P8` | App Store Connect, step B3 |
| `IOS_DIST_KEY` | Provided by Claude (`kambou-ios-distribution.key`), step B4 |

---

## A. Google Play

**A1. Developer account.** Sign up at <https://play.google.com/console/signup>.
Choose **Organization** if you have a company: it needs a free D-U-N-S number but can
publish right away. A **Personal** account must first run a closed test with at least
12 testers for 14 days before it can publish to everyone.

**A2. Create the app.** Play Console → *Create app*:
name `Kambou`, default language *French (France)*, *App*, *Free*, accept the declarations.

**A3. Android signing secrets.** Add the 4 `ANDROID_*` secrets from
`kambou-android-secrets.txt` exactly as written. Save that file and
`kambou-upload.jks` in a password manager. (If the key is ever lost, Google can
reset it, because Play App Signing keeps the real signing key.)

**A4. First upload (Google requires it by hand).**
1. GitHub → Actions → *Kambou release* → *Run workflow*: platforms `android`.
2. When it finishes, open the run and download the `kambou-android-release` artifact
   (a zip containing `app-kambou-release.aab`).
3. Play Console → Kambou → *Test and release → Testing → Internal testing* →
   *Create new release*. When asked about app signing, keep **"Let Google manage
   and protect your app signing key"**. Upload the `.aab`, then *Save*.

**A5. API access for automatic uploads.**
1. <https://console.cloud.google.com> → create a project named `kambou`.
2. *APIs & Services → Library* → search **Google Play Android Developer API** → *Enable*.
3. *IAM & Admin → Service accounts → Create service account*, named `kambou-ci`.
   You can skip the optional role steps.
4. Open it → *Keys → Add key → Create new key → JSON*. A file downloads.
5. Play Console → *Users and permissions → Invite new users* → paste the service
   account's email (`kambou-ci@….iam.gserviceaccount.com`) → *App permissions* → add
   **Kambou** → tick *Release apps to testing tracks* and *Release to production…* →
   *Invite user*.
6. Add the secret `PLAY_SERVICE_ACCOUNT_JSON` with the **full contents** of the JSON file.

## B. Apple App Store

**B1. Developer account.** Enroll at <https://developer.apple.com/programs/enroll/>
as an organization (needs D-U-N-S, the store shows "Kambou") or as an individual
(the store shows your own name).

**B2. Team ID.** <https://developer.apple.com/account> → *Membership details* →
copy the **Team ID** → secret `APPLE_TEAM_ID`.

**B3. API key.** <https://appstoreconnect.apple.com> → *Users and Access →
Integrations → App Store Connect API → Team Keys* (click *Request Access* the first
time) → *Generate API Key*: name `kambou-ci`, access **Admin**. Admin is needed so
the build can create signing certificates and register the app IDs automatically.
- Copy the **Issuer ID** (above the list) → secret `ASC_ISSUER_ID`
- Copy the key's **Key ID** → secret `ASC_KEY_ID`
- *Download* the `.p8` file (it can only be downloaded once), open it in a text
  editor and paste **everything**, including the `-----BEGIN/END PRIVATE KEY-----`
  lines → secret `ASC_KEY_P8`

**B4. Distribution key.** Claude gives you `kambou-ios-distribution.key`. Open it
in a text editor and paste everything, including the `-----BEGIN/END PRIVATE KEY-----`
lines → secret `IOS_DIST_KEY`. Keep the file in a password manager. The build uses
it to create and reuse the *Apple Distribution* certificate through the API.

> Signing goes through the App Store Connect API (`tools/ios-signing.mjs`), not
> Xcode's automatic signing: with this team, Xcode's cloud signing kept answering
> "Authentication failed" while the same key worked with the API.

**B5. First build: app IDs and app groups.**
1. GitHub → Actions → *Kambou release* → *Run workflow*: platforms `ios`.
   The build registers the 9 app IDs (`com.kambou.client` and its extensions) and
   turns on *App Groups* for them, then stops with a list of app groups to tick,
   because Apple's API can't link app groups to app IDs.
2. <https://developer.apple.com/account/resources/identifiers/list/applicationGroup>
   → **+** → *App Groups*: create `group.com.kambou.cloud` (description `Kambou`),
   then `group.com.kambou.apps` (description `Kambou apps`).
3. *Identifiers* → *App IDs*: open each `com.kambou.client…` identifier →
   *App Groups* → *Configure* (or *Edit*) → tick `group.com.kambou.cloud`
   (and also `group.com.kambou.apps` for `com.kambou.client` itself) →
   *Continue* → *Save*. 9 identifiers in all.

**B6. The app record (Apple doesn't let the API create it).**
1. App Store Connect → *Apps → + → New App*: platform iOS, name `Kambou`, primary
   language *French*, bundle ID **com.kambou.client**, SKU `kambou-ios`, full access.
2. Run the workflow again. The build then shows up in **TestFlight** after Apple's
   processing (about 15–30 minutes).

**B7. Encryption export compliance (France: ANSSI).**
Kambou builds ship **without end-to-end encrypted folders** for now
(`ios.disable_e2ee: true` in `brand/brand.json`), so the app only uses the HTTPS
built into iOS and declares exempt encryption (`ios.uses_non_exempt_encryption: false`).
That is the publisher's legal call to confirm. To bring end-to-end encryption back:
1. File the encryption declaration (*déclaration de fourniture d'un moyen de
   cryptologie*) with ANSSI: free, about one month.
2. App Store Connect → the app → *App Information → App Encryption Documentation*:
   upload ANSSI's acknowledgement; Apple returns a compliance code.
3. In `brand/brand.json`: `"disable_e2ee": false`, `"uses_non_exempt_encryption": true`,
   `"export_compliance_code": "<the code>"`, then run the release.

## C. After that

Tell Claude it's done. From then on, Claude handles builds, uploads, store listing
text and screenshots, and the weekly Nextcloud updates. You'll be asked for:
- the privacy / data-safety / content-rating questionnaires in both consoles
  (Claude drafts every answer for you to copy),
- a demo account on app.kambou.com for Apple's reviewers,
- pressing "release" for production if you want to keep that control.
