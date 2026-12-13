// Which local port the NetEase service listens on. The desktop app opens
// index.html?api=PORT: 3000 normally, another free port when some other program
// (a web dev server, say) already had 3000. Anything that is not a port means 3000.
export function apiPortFromSearch(search) {
  const n = Number(new URLSearchParams(String(search || '')).get('api'));
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : 3000;
}
