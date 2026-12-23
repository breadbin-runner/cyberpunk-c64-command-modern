# Third-party and asset notices

Cyberpunk C64 Command Modern includes the third-party software and assets identified below. Their individual licenses continue to apply.

## Runtime and libraries

- Electron 44.12.2: MIT; Chromium and other bundled third-party notices are supplied with the Electron distribution (`LICENSE.electron.txt` and `LICENSES.chromium.html`). https://www.electronjs.org/
- React 18.3.1 and React DOM 18.3.1: MIT. Original notices copied into `dist/licenses/react-LICENSE.txt` and `react-dom-LICENSE.txt`. https://react.dev/
- basic-ftp 6.2.6: MIT. Original notice copied into `dist/licenses/basic-ftp-LICENSE.txt`; also retained with the runtime dependency. https://github.com/patrickjuchli/basic-ftp
- Tailwind CSS 3.4.19: MIT. Build-generated CSS only; original notice copied into `dist/licenses/tailwindcss-LICENSE.txt`. https://tailwindcss.com/

Build-time dependencies retain their own notices when installed by npm. See `package-lock.json` for exact versions; the app does not require a live CDN.

## C64 font

`C64_Pro_Mono-STYLE.woff2` is included unchanged and under its original filename. Copyright 2010–2019 Style. The complete accompanying license is in `assets/license.txt` (source package) and `dist/assets/C64-FONT-LICENSE.txt` (app package).

Source: https://style64.org/release/c64-truetype-v1.2.1-style

Font and current license: https://style64.org/c64-truetype and https://style64.org/c64-truetype/license

The font is included unchanged under its own license from Style, which allows inclusion in software provided free of charge; it is not covered by the app's GPL license and may not be modified or sold separately.

Fonts loaded by users are not distributed with the app; users are responsible for the licenses of their own fonts.

## Version 3.3.0: deutsche Schrift-Ergänzung

`Command-Latin.woff2` ist eine Teilmenge von DejaVu Sans Mono für lateinische Sonderzeichen. Copyright (c) 2003 Bitstream, Inc.; DejaVu-Änderungen sind Public Domain. Der vollständige Lizenztext ist als `assets/Command-Latin-LICENSE.txt` im Quellpaket und als `dist/assets/Command-Latin-LICENSE.txt` im App-Archiv enthalten. Die ursprüngliche C64-Schrift bleibt unverändert.

Playwright wird ausschließlich als Entwicklungs-/Testabhängigkeit verwendet (Apache-2.0), nicht als Bestandteil der ausgelieferten App.

`Command-German.woff2` enthält eigenständig entworfene 8×8-Pixelglyphen für ä, ö, ü, ß, Ä, Ö und Ü. Keine Glyphenumrisse der Originalschrift wurden kopiert. Diese neuen Glyphen und ihr Erzeugungsskript stehen unter der MIT-Lizenz:

Copyright (c) 2026 Cyberpunk C64 Command contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## libsidplayfp-wasm 1.1.1
The local SID player includes libsidplayfp-wasm (GPL-2.0-or-later) by the libsidplayfp-wasm contributors. The distribution includes its license, notices, modifications and complete corresponding source in `dist/sid-engine/`. See https://github.com/chrisgleissner/libsidplayfp-wasm. C64 ROMs are not included.

It includes libsidplayfp 3.1.1 (commit `732fa8ec8131fc75aafc2eaea583ddcdeea2a3cc`) and libresidfp 1.2.3 (commit `32c8525418a643eaed8dfafa3d7039e250050cfa`), under GPL-2.0-or-later. Their corresponding source is in `dist/sid-engine/complete-source.tar.gz`.

## FFmpeg

World Radio and Windows video capture use FFmpeg 7.1.6 under LGPL-2.1-or-later. Windows includes the source, license, configure command, build script and checksum under `resources/ffmpeg`. On macOS, the build configuration is in `weltradio/FFMPEG-BUILD.txt`. The Linux package contains no FFmpeg and uses the version supplied by the distribution. The accompanying release files include the matching source archive and build configuration. [FFmpeg 7.1.6 source archive](https://ffmpeg.org/releases/ffmpeg-7.1.6.tar.xz).

## Hardware photographs

The Commodore 1541 photograph is by Evan-Amos. The 5¼-inch diskette photograph is by Load. Both photographers released their images into the public domain. The application resizes the photographs, uses a WebP encoding, and composites an original vector drawing of the drive latch and the diskette during a drive change. The transparent blue-lit C64 Ultimate photograph was provided for this project as IMG_4604.jpg. Image sources are included in `dist/assets/originals/SOURCES.txt`.

The portrait of Breadbin Runner is their own image. It is not covered by the app's GPL license and may not be reused outside this app.

## Command OS

Command OS uses the C64 runtime and Commodore disk I/O library from [cc65 2.19](https://github.com/cc65/cc65/tree/V2.19), distributed under the zlib license. The original license is included as `weltradio/CC65-LICENSE.txt`.

## Project works

Breadbin Runner distributes the application source code, Command OS and the SID diagnostic under GPL-2.0-or-later. The complete corresponding source is provided in the repository and the matching source ZIP for each release. The diagnostic uses a steady SID noise signal at two volume settings. See [the source notes](docs/HERKUNFT-UND-LIZENZ-NEON-SKYLINE-COMMAND-OS.md). The separate terms for third-party components, the portrait and the font still apply.

Contact the project by [email](src/contact.json) or use [GitHub Issues](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/issues).
