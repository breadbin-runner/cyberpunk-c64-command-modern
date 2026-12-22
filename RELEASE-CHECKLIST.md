# Community release checklist

## Local release checks

- Use the repository root containing package.json. Exclude the surrounding review material, local configuration, temporary profiles, test results and private photographs. Inspect `git ls-files` and the final source archive. Keep `NIGHT-SHIFT.d64` and `source/original.html`. The latter is the renderer input.
- Start from a clean copy. Follow [BUILD.md](BUILD.md) and check both modes of the privacy tests. Run npm ci, npm run build, npm test, npm run check and npm audit --omit=dev. Verify the opt-in behaviour and directory designer in both languages.
- Set `C64_PRIVATE_NEEDLES` locally to comma-separated name and email search terms plus `provider:example` for the upstream provider check, or use the ignored `.private-needles` file. Before **every** release, run the checks locally with the actual terms configured and treat any skipped identity or provider check as incomplete.
- Inspect the source tree, binaries and decompressed source archives. Never attach the search list. Check the existing public history separately before publishing. See [the privacy checks](docs/PRIVATSPHAERE.md).
- Attach the verified FFmpeg binary for each target, its platform-specific FFMPEG-BUILD.txt, FFMPEG-LICENSE.txt and the exact ffmpeg-7.1.6.tar.xz source archive to each release containing FFmpeg. Compare the source and binary SHA-256 values with [BUILD.md](BUILD.md). Retain scripts/build-ffmpeg-audio.sh and scripts/build-ffmpeg-windows.sh in the repository. Keep the executable files and FFmpeg archive outside Git.
- Include the complete libsidplayfp-wasm corresponding source and the app's GPL license. Include third-party notices and the separate terms for the font and portrait. Mention FFmpeg and libsidplayfp in About.
- Verify extracted app files, version, ASAR integrity, startup and FFmpeg licensing. For the matching arm64 Mac package use `node scripts/verify-community-package.cjs /path/to/extracted.app --allow-verified-framework`. This exception requires the pinned Electron 44.12.2 framework hash, all 103 provider matches, surrounding bytes and the complete Brotli dictionary. Without the flag the provider check rejects any occurrence. Private identity matches always block the release.
- Check the Windows installer and run the [native acceptance steps](WINDOWS-TEST.md) before calling it tested. Confirm the [contact address](src/contact.json). Only publish after the maintainer approves.
- For Linux, publishing a release starts [linux.yml](.github/workflows/linux.yml). It runs the tests, attaches the Debian package and adds its checksum to `SHA256SUMS.txt`. The package contains no FFmpeg. Wait for the run to finish, then install the attached package once on Neonkern or Ubuntu 24.04.

## First launch on macOS

**Deutsch**  
Die App ist lokal signiert und nicht von Apple notarisiert. Prüfe Quelle und SHA-256. Versuche die App zu starten. Wenn macOS lediglich den Entwickler nicht bestätigen kann, öffne unter macOS 15 oder neuer „Systemeinstellungen → Datenschutz & Sicherheit → Sicherheit“. Wähle beim Eintrag der App gegebenenfalls „Öffnen“, dann „Dennoch öffnen“. Bestätige bei Bedarf mit deinem Passwort. Die Schaltfläche ist etwa eine Stunde nach dem Startversuch verfügbar. Bei einer Warnung vor Schadsoftware oder beschädigten Dateien brich ab. [Anleitung von Apple](https://support.apple.com/de-de/guide/mac-help/mh40616/mac)

**English**  
The app is locally signed and has not been notarized by Apple. Verify the source and SHA-256 before launching it. If macOS only reports that it cannot verify the developer, try opening the app, then go to System Settings → Privacy & Security → Security on macOS 15 or later. Select Open if shown, then Open Anyway and enter your password if asked. This option is available for about one hour after the first attempt. Stop if macOS reports malware or a damaged file. [Apple guidance](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac) and [Sequoia change](https://developer.apple.com/news/?id=saqachfa).
