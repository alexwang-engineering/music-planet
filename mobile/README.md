# Nebula for iPhone

The iPhone app is the same player (`app/`) inside a [Capacitor](https://capacitorjs.com)
shell. The desktop app talks to NeteaseCloudMusicApi running as a local Node service;
an iPhone can't run that, so the app runs the package's own route modules in the
web view (`mobile/ncm/`) and sends their requests through Capacitor's native HTTP,
which may set the Cookie, Referer and User-Agent headers NetEase needs.

| Path | What it is |
|---|---|
| `mobile/ncm/request.js` | In-app port of NeteaseCloudMusicApi's `util/request.js` (weapi / eapi crypto, cookies) |
| `mobile/ncm/client.js` | Answers the paths the player asks for (`/search?…`, `/song/url/v1?…`) with the package's modules |
| `mobile/ncm/entry.js` | Bundle entry: plugs in Capacitor's native HTTP |
| `mobile/build.mjs` | Copies `app/` to `mobile/www` and bundles the client into `www/vendor/ncm-native.js` |
| `ios/` | The Xcode project (Swift Package Manager, no CocoaPods) |

## Put it on your iPhone

Needs a Mac with Xcode and Node 24 or newer (the Capacitor CLI requires it).

```bash
npm install
npm run ios:build     # builds mobile/www and copies it into the Xcode project
npm run ios:open      # opens ios/App in Xcode
```

In Xcode:

1. Plug in the iPhone and pick it as the run destination.
2. Target **App** → **Signing & Capabilities** → tick *Automatically manage signing*
   and choose your Team (a free Apple ID works).
3. Press Run. The first time, on the iPhone open **Settings → General → VPN &
   Device Management**, trust your developer certificate, and turn on
   **Settings → Privacy & Security → Developer Mode** if iOS asks.

With a free Apple ID the app stops opening after 7 days; press Run in Xcode again
to renew it. A paid Apple Developer membership makes it last a year and allows
TestFlight.

Run `npm run ios:build` again after changing anything in `app/` or `mobile/`.

## Test without an iPhone

`node --test test/ncm-native.test.js` checks the in-app client against a fake
NetEase. To see the app's page in a desktop browser, serve `mobile/www` and give the
page a stand-in `window.Capacitor` whose `Plugins.CapacitorHttp.request` answers
the NetEase URLs.

## Known limits

- Playback goes through Web Audio (crossfades and the visuals need it). The app
  sets the audio session to *playback* and declares background audio, but whether
  iOS keeps Web Audio running with the screen locked has to be checked on a phone.
- Album-colour visuals need NetEase's CDN to allow cross-origin reads from the app;
  where it doesn't, the player falls back to plain playback for that song, as on
  the desktop.
