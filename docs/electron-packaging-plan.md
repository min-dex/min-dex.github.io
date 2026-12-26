## Internal Mac bundle integrity

The internal Mac installer applies a local ad-hoc signature after Electron
Builder finishes assembling the bundle. Verify the mounted or installed
application with `codesign --verify --deep --strict` on ARM and Intel before
publication. Its app and profile identifiers remain unchanged. This seals the
bundle and does not use a paid certificate or Apple notarization. Gatekeeper
can still require explicit per-app approval for a browser download. An isolated
executable launch does not certify the Finder first-launch experience.

## 2026-11-06 Church internal delivery — supersedes signing choice below

The owner chooses unsigned church-only 1.0.0 delivery; equipment acceptance is
 deferred and actual broadcasts remain prohibited during verification. Keep the
 signed release command/certificate checks unchanged. The explicit internal
 configuration keeps Mindex app/profile identity and emits an internal build
 receipt, separate from isolated TEST packages and formal signed releases.

Internal updates find a newer complete `church-vX.Y.Z` GitHub release and
download the exact OS/architecture installer through the desktop download
manager. The main process verifies the GitHub asset's size and SHA-256 before
offering to open it. Before handing it to the OS, it checks the file again
and preserves or sets the platform’s internet download marker.
Installation and app replacement are manual on both platforms. Download and
installer opening recheck active output and unsaved edits. Earlier internal
versions still open the browser for the initial upgrade to this flow.
 Integrated web source `89fd081c` includes the completed lyric-timing preservation batch.
Local ARM installer source `f4b9538d` passed package parity, local RTMPS and
synthetic reinstall/restart data preservation; the combined source still needs
its own full web and native gate.

Signed updater, rollback and data-store paths remain unchanged. Package parity,
 synthetic installation/preservation and local RTMPS gates are still required.

## 2026-11-06 1.0.0 signed-release preparation

The owner now requests 1.0.0 delivery with broadcast-room equipment acceptance
explicitly deferred, and chooses certificate preparation followed by signed
publication. Actual YouTube broadcasting is not started by this work. Certificates
are not available/confirmed; do not weaken signing or publish unsigned packages
as a formal release. Keep the development channel until signing can be qualified.

Candidate includes public main `4bc17d5d` (save-return protection, catalog startup,
precise MP3 transport and approved r2 dawn default). Update package/audio checks
to the documented r2 bytes/hash/duration while retaining immutable older assets
and explicit worship attachments. Installed-app tests additionally check local
file decoding against independent PCM fingerprints. Intel Mac execution reuses
the same-run x64 artifact, checks local RTMPS and same-version reinstall/restart
preservation; it is distinct from ARM/Windows 0.9.0-test to 1.0.0-test upgrades.
All unsigned checks remain separate from real signing/notarization and signed
updater qualification. No production data or active worship output is changed.

# Mindex Electron Packaging Plan

## 1.0.0 signing preparation ·2026-11-04

Latest approved web source `8849ecfa` is merged into the native candidate after
`32aff00a`. Previous Windows/macOS installation, preservation, bundled MP3,
preview cache and local RTMPS receipts certify `32aff00a` only; the merged source
needs its own final gate. Keep `product-release.json` on development for now.
No actual broadcast or formal publication is authorized.

The owner has no confirmed Apple Developer ID or Windows signing certificate.
Do not inspect credentials/keychains or attempt signing to discover availability.
Public GitHub Releases returned an empty list on 2026-11-04; this does not certify
private drafts or the history of installations outside GitHub. Treat 1.0.0 as a
first-release candidate unless an actual prior signed installer is supplied.
The synthetic `0.9.0-test` upgrade proves data preservation, not a historical
production upgrade or signed updater delivery.

Preparation and later acceptance:

1. Run `node scripts/verify-release.mjs --offline` now; this uses synthetic
   credential values and does not sign, upload, or modify installed user data.
2. Later obtain platform certificates through the owner's release environment.
   Keep certificate passwords/private keys out of source and chat. For Mac,
   Developer ID signing and notarization credentials are both required.
3. Only after explicit signing authorization, review the release channel/version
   and clean exact source. On each matching host run
   `node scripts/release-electron.mjs --platform=mac --no-publish` or
   `node scripts/release-electron.mjs --platform=win --no-publish`.
   This retains signing, notarization, clean-source, unused-version and reviewed
   release-channel requirements, but uses `--publish never` and needs no
   publishing token. It can contact Apple's notarization service; it is not an
   offline test. It creates no GitHub Release/tag. Existing release commands
   without `--no-publish` still publish: do not run them for candidate acceptance.
4. Verify the generated installer/app signature and expected publisher using
   the target OS, Mac notarization acceptance, exact source identity and updater
   file size/hash. Keep installers, ZIPs, blockmaps and latest YAML together.
5. Install on isolated accounts/profiles with synthetic records. Check restart,
   original drafts/recovery/settings, bundled assets and local-only RTMPS.
   Never use real worship profiles or a live YouTube destination for this test.
6. For first release, establish a signed baseline; then qualify a genuinely newer
   signed candidate through a controlled update feed without publishing it to
   users. Cover download failure/retry, delayed installation during output or
   unsaved work, restart and independent data readback. Do not claim real signed
   updates from a same-source test version bump. Mac Intel execution remains
   separate from package-content parity on an ARM runner.
7. Record per-platform exact source/artifact hashes, signature/publisher and
   update evidence. Obtain separate formal-publication approval after these
   checks and physical capture/audio/output acceptance pass.

The manual `Desktop Packages` workflow with `publish_release=true` still creates
a DRAFT release after signing. It is not the no-publication path above. Ordinary
candidate pushes retain unsigned isolated TEST builds and no release creation.

## Product release policy · 2026-10-30

The user requests installed packages and meaningful versioned updates as the
default product delivery path. A successful Pages deployment is a web build,
not a new installed-app release. Keep the existing web build identifier for
diagnostics, and show the installed semantic version separately.

- Patch: fixes and stability improvements; minor: compatible user-facing
  features; major: a reviewed product milestone or incompatible change.
- Each desktop release has a concise Korean changelog, exact source commit,
  matching version/tag, installers and updater metadata. Do not bump a product
  version for each intermediate CI run or internal web deployment.
- Installers bundle the verified renderer. Do not silently substitute a newer
  hosted renderer beneath an installed version.
- Updates require confirmation and preserve sessions, drafts and preferences;
  defer installation during output, pending edits or saves. An upgrade from the
  previous signed version must be tested before declaring update completion.
- The current `0.1.1` package value is historical configuration, not proof of a
  published desktop version. Check actual releases before choosing the next
  version. Mindex 2.0 remains held until its existing release conditions pass.
- Prepare and verify unsigned isolated packages locally first. Public signing,
  notarization and update publication retain the existing release safeguards;
  never read credentials to discover whether they are available.

Mindex keeps the existing web UI as the renderer. Electron is only responsible for the desktop shell: stable Chromium runtime, native presenter windows, app updates, and later native helpers.

## Goals

- Same UI code as the web version.
- Windows-friendly installed app for non-technical users.
- Presenter output opens as a native fullscreen window, not a browser popup.
- Supabase remains the source of truth.
- Preserve local sessions, recovery drafts and preferences across updates.
- Updates should feel simple: notify, download, restart.

## Architecture

```text
Electron main process
├─ loads bundled index.html through loadFile (file://)
├─ creates controller BrowserWindow
├─ creates fullscreen presenter BrowserWindow
├─ owns auto-update lifecycle
└─ exposes a small preload bridge

Renderer
├─ existing index.html/app.js UI
├─ Supabase client with anon key only
├─ BroadcastChannel presenter state
└─ optional Electron bridge when installed app is running
```

## Update Strategy

Mindex uses GitHub Releases (`min-dex/min-dex.github.io`) through `electron-updater`,
matching `build.publish` in `package.json`.
Packaged apps check on startup. The main process owns update state across renderer
reloads. Downloads and installation both require operator confirmation. Automatic
installation on quit is disabled; do not silently update on ordinary app exit.

- The controller toolbar provides `업데이트 확인` and `방송` on Mac and Windows.
  The OS menu keeps the standard app commands. The update button retries failed
  checks, reports progress, and offers a downloaded update again after "later".
- Defer prompts while the native presenter is open. Main-process installation
  also rechecks the presenter window immediately before `quitAndInstall`.
- Renderer blocks installation while edits or saves are pending. Save first and
  use the toolbar update button again. Update errors must not print token-bearing URLs.
- Only the controller window can invoke update IPC. Output-window reloads cannot
  download or install updates. Preload event subscriptions return unsubscribe.
- `MINDEX_DISABLE_UPDATES=1` keeps packaged test builds offline. Dev builds never
  check. The web app does not load the desktop updater.

## Preparing and building later

1. Use the pinned package manager and lockfile: `pnpm install --frozen-lockfile`.
2. Run `pnpm electron:check`. This is an offline check: updater/IPC/UI behavior,
   runtime inclusion and packaging config; it never publishes or reads secrets.
3. Bump `package.json` above the last desktop release, review and commit the
   checkout. Web asset version and desktop semantic version are independent.
4. Local unsigned check: `pnpm electron:pack:raw`. Distribution files without
   publishing: `pnpm electron:dist:mac:arm64`, `pnpm electron:dist:mac:x64`, or
   `pnpm electron:dist:win:x64`. These explicitly use `--publish never`.
5. When authorized to publish, run `pnpm electron:release:mac` on macOS (builds
   arm64 and x64 together) or `pnpm electron:release:win` on Windows (x64).
   `pnpm electron:release` selects the host platform. Release commands validate
   a clean committed checkout and credentials before cleaning local dist, force
   code signing, then publish and remove only intermediate unpacked directories.

Credentials are supplied by the release environment, never stored in this repo:

- Both platforms: `GH_TOKEN`, `CSC_LINK`, `CSC_KEY_PASSWORD` (the certificate
  must be appropriate to that platform).
- macOS: Developer ID Application certificate, plus notarytool API credentials
  (`APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`) or
  `APPLE_KEYCHAIN_PROFILE`. The pinned builder 26 uses a legacy path for
  `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`; unset those for this release path.
- Windows does not require Apple credentials. The certificate is still required
  by this project's release gate and `forceCodeSigning`.

The macOS artifact must be Developer ID signed and notarized. A local
`electron:pack` build is for testing only and must not be distributed. The local
pack script clears the quarantine attribute from `dist/mac-arm64/Mindex.app`
after building, which reduces Gatekeeper trash/block prompts on the developer
machine. It is not a substitute for signing and notarization; shared or
downloaded builds still need `pnpm electron:release`.

Use `pnpm electron:pack:raw` only when the unsigned app bundle needs to be
inspected exactly as electron-builder produced it.

## Release Versioning

- Increase the semantic version in `package.json` before every public desktop
  release. An installed app only accepts a strictly newer version.
- Build and publish from the reviewed commit, then tag that same commit as
  `v<version>` in GitHub.
- The GitHub Release must include the installer/archive and electron-builder's
  update metadata. Do not hand-upload only a DMG.

## Data And Schema

Supabase is the primary database. Electron should not add a competing local database.

Local data is limited to:

- Supabase session/cache managed by the client.
- Last opened screen state.
- Media/cache files if needed later.

Schema changes should be backward-compatible first. Old cache can be invalidated by a cache version instead of migrated.

Do not embed service role keys or private Supabase secrets in the desktop app.

## Verification boundary — 2026-10-11

Offline tests cover single-flight checks/downloads, network failure and retry,
install readiness, disabled updates, renderer reload state, deferred prompts,
unsaved edit protection and main-process IPC/live-output guards. Mac builds
include both DMG and ZIP; architecture-specific artifact names avoid collisions.
A release is not validated until a genuinely older signed installation upgrades
to the newer signed build on each supported OS/architecture. Verify relaunch,
version, preserved local drafts/session, and native presenter output. No signed
installer, notarization submission or GitHub Release was produced in this work.

## Isolated test packages and GitHub builds

- `pnpm electron:test:mac` builds Apple Silicon and Intel DMGs;
  `pnpm electron:test:win` builds the x64 NSIS installer. Outputs live in
  `dist/test/`. `electron-builder.test.cjs` uses the distinct `Mindex Test`
  name, `kr.mindex.app.test` identity and `mindex-test` package name, isolating
  user data from the production app. Do not copy production session files.
  The Supabase backend is still the same operational database: package isolation
  does not make edits disposable. Test navigation/output without creating fake
  services or altering curated worship data.
- These unsigned/unnotarized packages have a baked-in update-disable flag.
  They cannot download a production update or install over the official app
  through the updater. OS security prompts are expected; they are for local
  acceptance testing, not public distribution.
- GitHub `Desktop Packages` defaults to unsigned test artifacts, retained for
  seven days. Download them from the workflow run; no release is created. The
  packaging work branch triggers this same test path when build config changes.
- For a future signed build, manual `publish_release=true` requires the platform
  certificate secrets and, on macOS, `APPLE_API_KEY_CONTENTS` (p8 contents),
  `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`. The key is written only to runner temp
  and removed after the build. Do not paste credentials into chats or source.
- Signed jobs build both Mac architectures together so `latest-mac.yml` is not
  overwritten by competing jobs. Upload ZIP/DMG/EXE, blockmaps and latest YAML
  with original filenames. The final job creates a DRAFT for the exact source
  commit; existing releases/tags are rejected. Validate upgrades before manually
  publishing it. Tag pushes no longer publish anything automatically.
- Use current runners (`macos-15`, `windows-latest`) and Node 22 for pnpm 11.

## Integrity remediation — 2026-10-13

At that remediation Electron was pinned to43.7.9 (the maintained43 line), electron-builder to
26.15.3 and electron-updater to 6.8.9. Transitive packages were refreshed within
their supported ranges. The global-agent 3 override to 4.1.3 removes roarr's
vulnerable sprintf-js dependency; bootstrap/createGlobalProxyAgent stay available.
Squirrel Windows installer build scripts are explicitly disabled because the
Windows distribution uses NSIS. The pnpm lockfile and workspace policy are part
of the release input. Desktop CI audits the complete dependency graph, including
Electron even though it is classified as a development dependency.

Local validation uses an isolated unsigned Apple Silicon app and an ephemeral
Electron profile with external network blocked. Signed installation/upgrade on
customer Macs and Windows remains a separate physical acceptance test; it is
not implied by a successful web deployment or unsigned package build.


### Security patch repair ·2026-10-24

Keep `pnpm audit --audit-level=moderate` unchanged. Electron43.8.1 fixes the
[certificate-revocation advisory](https://github.com/advisories/GHSA-jr5w-w6x2-84p9).
The existing Undici6/7 branches use6.29.1/7.30.1 and fast-uri uses3.1.9;
scoped overrides replace only the vulnerable6.29.0/3.1.8 transitive versions.
The updater and builder versions, installer identity/isolation, signing gates,
user profile and database paths remain unchanged. Security audit10→0 and offline
updater/package preflight pass locally. Actual Mac/Windows CI installer creation
and publication evidence must be recorded separately; no signed release is implied.

## Shared product identity ·2026-10-30

`package.json.version` is the single product semantic-version source. Keep
`mindex-release.json.version` as the web asset/cache build identifier. The two
values have different jobs; intermediate web deployments do not bump products.
`product-release.json` owns the development/release channel, Korean changes and
upgrade notes. It intentionally has no duplicate product version. Version 0.1.1
remains development configuration: public GitHub Releases returned none during
this audit; the existing stable-2026-08-16 tag is not a versioned desktop release.

Pages staging and Electron beforePack generate `mindex-build.json` from the same
committed HEAD: product version, channel, exact source commit, web build ID and
a deterministic tree digest of shared renderer/scripts/assets. The generated
file is excluded from Git to avoid self-referential commit IDs. Pages still stages
only git archive bytes. Packaging refuses dirty tracked files, untracked runtime
assets and symlinks. Runtime includes now cover all Remote/draft modules.
The historical `data/` directory remains excluded from native packages and the
shared runtime digest; its source files are preserved. Runtime hymn structure
uses the existing root-level generated JSON. Pages archive policy is unchanged.
The installer must not acquire old worship snapshots via a broad data glob.

The app information section of the existing connection panel shows development
vs test vs release explicitly, with installed version separate from web build.
Missing receipt never claims a product release. Desktop always loads its bundled
renderer. Development/test packages cannot join automatic updates. Release
publication requires an explicitly reviewed release channel and an unused remote
version tag; reuse of an already published version is refused. Korean changelog
and exact source are included in the draft release. Existing output/dirty-edit
installation guards remain mandatory. No version bump, signing, notarization,
installation or public Release is authorized by this preparation.

Unsigned validation: commit the candidate, use the isolated test builder config
with identity discovery disabled and `--publish never`; never use operational
profiles. macOS/Windows installer and updater parity still require artifact and
upgrade verification before a formal product release. Synthetic checks cannot
certify physical output or signed upgrade behavior.

Formal web publication is additionally fail-closed: a `release` channel manifest
requires the remote `v<productVersion>` tag (peeled for annotated tags) to match
the exact source commit. Development builds do not consult remote tags. Build
signed desktop candidates first, verify upgrades and publish the reviewed version
tag/Release, then publish the matching formal web artifact. Later source changes
cannot continue claiming that formal version; return to development or review a
new version. None of these promotion steps have been performed by this work.

Historical 2026-10-30 target was **1.0.0** with Dawn preview-only. The user
authorized the approved Dawn theme on 2026-11-08 for the next church-internal
update. This changes branding, not the unsigned delivery or real-device checks.

Unsigned native smoke may opt into `MINDEX_ISOLATED_TEST=1`. Only a test-marked
package accepts it; before any renderer starts, a fresh temporary profile is
selected, outbound web requests and permissions are denied, audio is muted, and
presenter-output IPC is refused. This mode never copies an installed profile.
It does not certify real output or online upgrades.

## Installed-app audit · 2026-11-07

The published church-v1.0.0 source is c61f6a84. Later web commits do not silently
replace its bundled renderer. Follow-up source incorporates current main.
Internal update downloads recheck output and candidate identity immediately
before opening the installer URL; a simultaneous fresh lookup cancels the old
request. Recovery clears stale error text. No automatic installer execution.
Draft publication resolves the release database ID before checking uploaded
asset digests, because an unpublished tag endpoint returns 404. Required web,
platform, preservation and asset checks remain mandatory.

Presenter mutations and native Keynote import accept only the main controller's
main frame, matching updater IPC ownership. Foreign windows and child frames
receive `untrusted-window` without opening/closing output or importing a file.

Manual source-link keyboard acceptance explicitly reactivates the opener after
closing each popup. This avoids racing WebKit focus restoration; exact source
URLs, click/Enter activation, noopener and unchanged app route/history assertions
remain in place. This is test synchronization, not a runtime behavior change.

### Waiting video compatibility

The desktop installer bundles the current ping-pong waiting loop. The two
retired generated waiting loops remain at their existing public URLs for old
links and are excluded from the installer and the shared renderer fingerprint.
The installer audit checks the retired files are absent and verifies the
remaining runtime files against committed bytes.


## Dawn and output-start continuity · 2026-11-08 candidate

The approved Dawn blue–lavender–pink cross replaces the flat brand mark on the
boot screen, main/Remote headers, web icons and native Mac/Windows icons. Existing
light/dark colors and button geometry remain the established app rules; preview
release dialogs and obsolete preview claims are not copied into production.

Native output stays hidden with a black fallback until the renderer commits its
first prepared slide and acknowledges after two animation frames. Only the output
main frame may acknowledge; other windows/subframes are rejected. Ordinary document
ready-to-show does not reveal output. A 30-second startup failure closes only that
unready output and reports failure. A ready worship editor and outline remain
mounted while output freshness validation runs; initial loading remains guarded.

Internal update checks compare the public rendererTree to the installed receipt.
Unknown/offline web status cannot be called synchronized, and a different renderer
is reported separately from the latest available installer. No live renderer replacement, forced reload, background installation or editing/output interruption.

Windows x64 internal builds since 1.3.0 and Apple Silicon internal builds with the new UI pack loader can stage compatible UI changes after user
confirmation. The publisher includes the committed UI file list and shell digest
in internal-build.json after exact web and native checks. The app checks the
GitHub Releases API digest and commit, identical native shell and ordered file
allowlist, then downloads only changed JS/CSS at that commit with size and SHA-256
checks. The trust boundary is the same GitHub publisher as the internal installers.
Electron safeStorage protects the cached receipt for the current OS user.
It is not an independent publisher signature. Never load UI from the Pages status
check. Unsupported changes and failed verification use the manual installer flow.
The controller and output use one verified in-memory snapshot across the process.
On both macOS and Windows, the file-based boot loader requests that snapshot before loading scripts or styles. Test the effective manual content as well as the update receipt. Mac builds through 1.4.3 require a full installer to receive the corrected loader.
The next start tries staged data once. A failed boot restores the previous snapshot
or bundled UI on restart. After controller startup, remove only unused pack blobs.
Keep native installer security markings. After successful load, prune completed
installer downloads by app-owned receipt, platform, version, size and digest only.
User documents, backups and prepared worship are outside both cleanup roots.
Publication still requires exact-source Cloud, native platform and public receipts.

Windows internal/TEST builds disable signing only (`signExecutable:false`),
retaining executable icon/version resource editing. Platform CI additionally
installs the hash-verified published 1.0.0 and 1.0.1 installers into disposable
marker-owned directories, seeds synthetic records in isolated profiles, replaces
them with the candidate, and verifies upgrade/restart preservation. No real
profile or operational data is read. Compact receipts survive successful cleanup.

Native first-frame reveal readiness lives in `mindex.presenter-lifetime.js`;
changes to this installed-window lifecycle module and generated `mindex.icons.js`
trigger Desktop Packages.
The native IPC sender guard remains in `electron/main.js`.

### CI resource bounds and signed encoder identity · 2026-11-08

Mac ad-hoc signing rewrites the FFmpeg signature, so installed engine bytes are
compared with a source-SHA/architecture-bound receipt from the strictly verified
signed build. The receipt also pins the verified pre-signing encoder digest;
Intel repeats that input comparison and installed-app codesign check. Binary
comparisons use compact SHA-256 digests rather than formatting full Buffer diffs.
After TEST acceptance and artifact upload, CI removes only its marker-owned
fixtures and reproducible TEST/prior-test trees. Current internal installers and
proof JSON remain. Completed internal fixtures are similarly removed before
sequential published-version upgrades. The 20 GiB reserve plus 6 GiB upgrade
budget remains unchanged; cleanup is forbidden outside disposable CI.

After successful installed internal checks and signed-engine receipt capture,
CI also removes only the reproducible `dist/internal/win-unpacked`, `mac-arm64`
and `mac` build trees. Installers and engine/proof receipts remain for upgrades
and publication; free space is logged before each published-version upgrade.

Windows may retain app.asar briefly after the isolated Electron process closes.
Validated disposable-tree cleanup retries only Windows sharing/lock violations
(32/33), at most 20 seconds; other errors fail immediately. Upgrade preservation
receipts are written and compared before cleanup, with no production profile use.

Windows CI sets both TEMP and TMP to RUNNER_TEMP before package preparation.
Python fixtures and Node/Electron isolated profiles therefore share the runner
volume; published upgrades assert that root before measuring the 26 GiB budget.
This avoids checking D: while accidentally allocating the upgrade fixture on C:.

## Installed scripture packs

The desktop reader loads complete editions from the application's
`Resources/scripture-packs` directory or the existing Electron profile's
`mindex-packs/scripture` directory. The profile copy takes precedence when an
edition ID matches, so an edition can survive replacement of the application.
Restart to load a newly installed pack. Web continues to use its server editions.
A VPL-derived WEB Classic pack uses an independent reader edition ID. It does
not take over the server WEB Classic ID or change stored worship references.

Build a WEB Classic pack with `python3 tools/build_scripture_pack.py SOURCE_ZIP
OUTPUT.mindex-bible.json`. Keep the generated corpus and the public source archive
outside this repository. A local companion installer can include the pack using
`electron-builder --config electron-builder.scripture-pack.cjs --publish never`
with `MINDEX_SCRIPTURE_PACK_DIR` pointing to that external directory. The ordinary
installer continues on its existing signing and publication path. The pack
supplies book metadata, chapter reads, paged text search, and citation lookup.
The worship connection and start-output checks continue to apply.

Keep large media in separately versioned packs when migrating them. Replace
a pack only after validating its manifest and content. Before removing a
retired asset after an upgrade, check references from saved worship and retain
the file if existing history still needs it.

## Installed shared media pack

The first shared pack contains the regular and Christmas waiting videos, the
2026 and 2027 prayer tracks, and the dawn BGM. Native requests keep their saved
`assets/presenter/…` URLs and prefer an installed pack in the Electron profile.
A bundled pack and the ordinary app asset are fallbacks. Web playback and media
attached to a specific worship continue to use their existing URLs.

Export the five existing assets to a directory outside the repository with
`node tools/shared_media_pack.cjs build assets/presenter PACK_DIRECTORY 1`.
With the app closed, apply a pack using
`node tools/shared_media_pack.cjs apply PACK_DIRECTORY ELECTRON_PROFILE`.
A verified pack can be reused when building a local application-only update
with `electron-builder --config electron-builder.media-pack.cjs --publish never`
and `MINDEX_SHARED_MEDIA_PACK_DIR` pointing to the pack. Set
`MINDEX_EMBED_SHARED_MEDIA_PACK=1` for a self-contained local first installation.
The ordinary release configuration is unchanged, and the local build does not
enter the release updater channel.

Install new bytes before switching the pack manifest. Use a new filename when
the content changes. An omitted filename remains available for older services.
After checking saved worship and history for references, a reviewed pack update
can explicitly retire a previous filename with `--retire=FILE`. Remove its
managed blob only after the new manifest is active and no retained entry shares
it. Keep the 2026 prayer track for historical services.

Desktop 1.2.2 is the transition release. Its installers include the initial
pack in `Resources/shared-media-pack` and keep the five files outside
`app.asar`. On normal startup the app saves the verified seed to the existing
profile in a worker and can play the bundled copy while that runs. The pack is
kept across app replacement. The first installer still transports the initial
media bytes to support an offline first install. The local app-only variant
excludes the initial pack and uses a previously prepared profile pack.

## Icon and font build inputs

Keep the Lucide source library, the unsegmented MindexSans common font and
the two font generation manifests in source control for reproducible builds.
Exclude those four inputs from the desktop archive. Ship the generated icon
subset, runtime font segments, full fallback fonts and licenses. Verify the
packaged file list against the renderer identity. These packaging changes
belong to a desktop release and change the shell compatibility hash.

## Verified installer deltas

Build the complete desktop bundle first. Keep the normal full installer as
the independent offline bootstrap and fallback. For measurements, stream an
uncompressed tar of the finished bundle into the local builder. BASE is a
known previous installation's Resources directory with app.asar and the
shared media seed. It must never be a user profile.

```sh
set -o pipefail
COPYFILE_DISABLE=1 tar -C "$OUT" -cf - "$APP" | python3 tools/desktop_delta.py "$BASE" update.delta
python3 tools/desktop_delta.py "$BASE" update.delta --verify "$TARGET_SHA256" "$TARGET_SIZE" --output rebuilt.tar
```

The builder prints the target tar SHA-256, byte count and reused byte count.
Compare with the independent build digest and length.
The local-only D1 experiment was superseded before release. D2 references
identify an allowlisted resource by filename digest, byte offset, length
and SHA-256. The decoder only reads referenced ranges. It never accepts
paths from a patch and verifies each range and the full output. The tool
never extracts archives or replaces applications. Use only trusted local
artifacts, discard incomplete outputs on any pipeline failure and fall back
to the full installer for missing or corrupt resources.

The church updater uses the actual DMG or EXE as its reconstruction target.
The tar measurement above is a separate diagnostic. During the latest pinned
upgrade check, generate an optional patch against the old installed resources
before replacing the fixture. During the eligibility scan, hash the target
and retain D2 references and literal offsets only. Re-read just the literal
ranges to emit the patch. Skip if less than 20% of the installer bytes
are reusable or the patch exceeds 80% of the full download. Verify the exact
installer by both the Python builder and Node desktop decoder. Bind patch
bytes to the same tested source and run as the full candidate, and check
the draft asset size and digest before publication.

Clients match platform, architecture, installed native version (even after
a UI-only update), and the same release's exact full asset. A compatible verified UI pack takes precedence on supported builds.
Mac 1.3.1 and earlier require a native installer to obtain this loader.
Never rewrite a signed bundle or remove quarantine attributes. Stage patches only when both files fit
with 256 MiB spare. If only the full installer fits with that reserve,
use it directly. When neither fits, tell the user to free disk space before
downloading. Verify the patch using GitHub release asset metadata.
Rebuild in a worker, stop on live output and verify the complete installer
again before offering the unchanged manual open flow. Never open a patch.
On missing or corrupt base data, discard staging and fall back once to the
regular download. Keep the normal quarantine or Zone.Identifier marking.
Only clients with the new decoder can consume this transport.

For media export and profile seeding, request filesystem copy-on-write
clones with normal copy fallback. The two paths stay independently writable
and every managed copy still passes SHA-256 verification.

After restart, consult prior completed downloads only following a fresh
internal release lookup and download confirmation. Require an exact name,
size and digest match and rehash the bytes. Check again before opening.
Do not recursively discard a reused directory. After upgrade, verified
installer and delta receipts for the installed or older version may be
pruned only for the matching platform. Keep unrelated files intact.

### Idle update work · 2026-12-15

Startup checks and verified installer cleanup wait while presenter output or a
broadcast is active. Cleanup checks again while hashing and before deletion.
Web parity and compatible UI receipt lookup overlap. UI staging still requires
confirmation and takes effect on restart. A live interruption keeps the partial
choice available. A full installer already downloading can finish but may not
be opened during output. Interrupted cleanup retries at the next launch.
