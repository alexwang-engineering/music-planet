// Stand-in for the Node built-ins (fs, path, os, zlib, crypto) that
// NeteaseCloudMusicApi's helpers import, for the iPhone bundle (see mobile/build.mjs).
// The player never takes the paths that need them; the one file read at start-up
// (the mainland IP list) simply comes back empty.
module.exports = {
  join: (...parts) => parts.join('/'),
  resolve: (...parts) => parts.join('/'),
  readFileSync: () => '',
  tmpdir: () => '/tmp',
}
