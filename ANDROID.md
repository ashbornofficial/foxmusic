# Fox Music - Android

The Android app is the same React UI wrapped with **Capacitor 8**, plus a native plugin (`StarlightNative`, in `android/app/src/main/java/com/starlightfm/app/`).

| Feature | How it works |
|---|---|
| Phone UI | Bottom tabs (Home / Library / Search / Discover / Playlists), mini player, full-screen player, full-screen lyrics, "More" menu. Default theme: white + violet. |
| Local music | System file picker (files or a folder). Files are copied into the app's private storage (`files/music`); tags and cover art are read natively. |
| YouTube | NewPipeExtractor: search and audio streams, nothing to install. |
| Downloads | Saved to `Music/Fox Music` (MediaStore) and added to the library automatically (`Local files`). |
| Background play | Foreground media service (`PlaybackService`) with notification, lock-screen controls, wake lock + Wi-Fi lock; Settings has an "Allow background play" button for battery optimisation. |
| Sleep timer | Fade-out, last-song fade, offline sleep sounds; the notification shows a live countdown with a "Sleep +10 min" button, backed by a native alarm so it still fires while the phone dozes. |
| Wake-up alarm | `setAlarmClock` opens the app (`vanillamusic://alarm`) even when it is closed or the screen is locked; the volume rises slowly. |
| Lyrics | LRCLIB, then NetEase and lyrics.ovh (`src/lib/lyrics.js`); timing nudge, text size and auto-scroll in the lyrics screen. |
| Artist pages | MusicBrainz and Wikipedia, through `httpGet` (only whitelisted hosts). |
| Shortcuts | Long-press the icon: About developer, Search songs (`vanillamusic://` links, `res/xml/shortcuts.xml`). |

## Not on Android (yet)
- Equalizer and volume normalizer: there is no Web Audio graph on Android, because an AudioContext that starts suspended would mute the player.
- Real-spectrum visualizer for your own files (the visualizer shows moving visuals instead).
- Phone remote, MCP server, Discord status: desktop only. (YouTube playlist import works on Android since 1.15: the first 300 songs, through NewPipe.)
- Plugins work, but their network calls follow the browser's CORS rules, so only websites that allow it will answer.

## Build a debug APK
Needs JDK 21 and the Android SDK (`ANDROID_HOME`).
```bash
npm install
npm run android:apk      # builds the web app, syncs it into android/, runs gradle
# -> android/app/build/outputs/apk/debug/app-debug.apk
```
On Windows, if `npm run android:apk` cannot find `gradlew.bat`, run `npm run android:sync` and then `gradlew.bat assembleDebug` inside the `android` folder.

After changing anything in `src/`, run `npm run android:sync` again before building in Android Studio (`npm run android:open`).

To preview the phone layout on your PC: `npm run dev`, then open `http://localhost:5173/?mobile=1`.

## Status
- The debug APK is signed with the debug key. A Play Store build needs your own keystore.
- YouTube changes its site often; if search or streams stop working, update NewPipeExtractor (`android/app/build.gradle`).
- Not yet tested on every phone brand. Phones with strict battery savers (Xiaomi, Oppo, Vivo, Samsung) need the battery set to "No restrictions" for background play.
