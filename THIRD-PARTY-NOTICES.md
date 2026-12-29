# Third-party notices

AI Edit Studio itself is MIT licensed ([LICENSE](LICENSE)). The engine uses only modules that are built into Node.js; there
are no npm packages in the npm package or the download zip. Playwright is used for tests only.

## FFmpeg

FFmpeg and ffprobe run as separate programs. The npm package and the zip do not contain them: they use the FFmpeg on your computer.

The Windows and Mac apps do contain them, unchanged, in `resources/engine/tools/ffmpeg` (`Contents/Resources/engine/tools/ffmpeg` on a
Mac). These builds include x264 and other GPL parts, so they are under the **GNU General Public License, version 3 or later**
(https://www.gnu.org/licenses/gpl-3.0.html).

| App | Build | Source code |
| --- | --- | --- |
| Windows | [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds), GPL, shared | https://ffmpeg.org/download.html and the build scripts in that repository |
| Mac | [jellyfin/jellyfin-ffmpeg](https://github.com/jellyfin/jellyfin-ffmpeg), GPL, portable | the same repository, at the tag of the build |

The exact builds with their checksums are in [`desktop/tools.json`](https://github.com/laaielichter/Ai-edit-studio/blob/main/desktop/tools.json),
and `SOURCE.txt` next to the programs names the one you have. You may replace them with your own build. FFmpeg is a
trademark of Fabrice Bellard. If you cannot get the source code from these places, open an issue and you will get it.

## Electron and Chromium

The apps are built with [Electron](https://github.com/electron/electron) (MIT), which contains Chromium and Node.js. Their licenses are in
`LICENSE.electron.txt` and `LICENSES.chromium.html` in the folder of the Windows app, and in the
[Electron release](https://github.com/electron/electron/releases) of the version in `desktop/package.json`. Updates on Windows use
[electron-updater](https://github.com/electron-userland/electron-builder) (MIT).

## whisper.cpp

The Mac app contains `whisper-cli` from [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT, © The ggml authors). On Windows, and
without the app, it is downloaded only when you install speech recognition. The speech models (MIT, © OpenAI) are always a download.

## Fonts, music and footage

None are included. On Windows the renderer uses the Segoe UI font of the system when it is there.
