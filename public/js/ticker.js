// A clock that keeps going when the page is in the background.
let t = 0; onmessage = e => { clearInterval(t); if (e.data) t = setInterval(() => postMessage(0), e.data); };
