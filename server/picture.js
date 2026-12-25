// Checks an uploaded profile picture by looking at the bytes, not at its name.
// Browsers send photos as a small PNG; GIFs come as they are, so they can move.
export function checkPicture(b) {
  const bad = m => { throw new Error(m); };
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') {
    if (b.length > 600e3 || b.readUInt32BE(16) > 512 || b.readUInt32BE(20) > 512) bad('That picture is too big.');
    return 'image/png';
  }
  if (b.length > 13 && /^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) {
    const w = b.readUInt16LE(6), h = b.readUInt16LE(8);
    if (b.length > 5 * 1024 * 1024) bad('That GIF is bigger than 5 MB. Pick a smaller one.');
    if (!w || !h || w > 1200 || h > 1200) bad('That GIF is too wide or too high.');
    return 'image/gif';
  }
  return bad('Use a photo, PNG or GIF.');
}
