import { STANDARD } from './standard.js';
// Piece styles. All sets except the traditional one are drawn here as SVG: a shape family, two colour
// sets, extras such as horns or a halo, and an optional animation.
const BASE = '<path d="M21 91h58v-6q0-6-8-7H29q-8 1-8 7z"/>', COLLAR = y => `<rect x="35" y="${y}" width="30" height="6" rx="3"/>`;
const SHAPES = {
  classic: {
    p: `<path d="M42 45h16q1 18 13 33H29q12-15 13-33z"/><circle cx="50" cy="33" r="14"/>${COLLAR(44)}`,
    r: '<path d="M27 19h11v8h7v-8h10v8h7v-8h11v20l-8 7 3 32H32l3-32-8-7z"/><path class="ln" d="M34 46h32"/>',
    n: '<path d="M33 78c0-16 15-22 14-32-7 4-14 8-20 6-6-3-7-8-3-13 6-7 9-13 16-18l1-11 9 7c19 2 27 23 24 61z"/><path class="ln" d="M57 25c9 8 11 20 10 34"/><circle class="dk" cx="42" cy="31" r="3"/>',
    b: `<path d="M42 53h16q1 14 13 25H29q12-11 13-25z"/><path d="M50 15c17 14 21 27 11 39H39c-10-12-6-25 11-39z"/><circle cx="50" cy="13" r="5"/><path class="ln" d="M53 27l8 10"/>${COLLAR(52)}`,
    q: `<path d="M35 53h30q0 14 8 25H27q8-11 8-25z"/><path d="M23 29l13 26h28l13-26-15 12-4-22-8 19-8-19-4 22z"/><circle cx="23" cy="27" r="4.5"/><circle cx="42" cy="17" r="4.5"/><circle cx="58" cy="17" r="4.5"/><circle cx="77" cy="27" r="4.5"/>${COLLAR(54)}`,
    k: `<path d="M34 57h32q1 12 8 21H26q7-9 8-21z"/><path d="M46 6h8v7h7v8h-7v10h-8V21h-7v-8h7z"/><path d="M50 32c25-9 33 9 18 26H32C17 41 25 23 50 32z"/><path class="ln" d="M50 34v22"/>${COLLAR(56)}`,
  },
  geo: {
    p: '<circle cx="50" cy="58" r="20"/>', r: '<path d="M26 26h48v52H26z"/><path class="ln" d="M42 26v14M58 26v14"/>',
    n: '<path d="M28 78V24h22l26 26v14H52v14z"/><circle class="dk" cx="46" cy="40" r="4"/>', b: '<path d="M50 14l27 64H23z"/><path class="ln" d="M50 38v22"/>',
    q: '<path d="M50 12l11 22 25-6-12 24 12 26H14l12-26-12-24 25 6z"/>', k: '<path d="M40 10h20v18h18v20H60v30H40V48H22V28h18z"/>',
  },
  jelly: {
    p: '<path d="M28 78c-4-34 6-46 22-46s26 12 22 46z"/>', r: '<path d="M24 78V30q0-8 8-8 7 0 7 9 0-9 11-9t11 9q0-9 7-9 8 0 8 8v48z"/>',
    n: '<path d="M30 78c0-10 4-18 4-22-14 6-20-4-14-14 6-9 12-20 24-24 2-10 10-10 12 0 22 6 22 32 20 60z"/>', b: '<path d="M26 78c0-26 10-36 14-46 3-10 6-20 10-20s7 10 10 20c4 10 14 20 14 46z"/>',
    q: '<path d="M22 78c2-20-6-34-6-46 0-8 9-8 12 0l5 9c2-10 3-26 8-26 6 0 7 10 9 18 2-8 3-18 9-18 5 0 6 16 8 26l5-9c3-8 12-8 12 0 0 12-8 26-6 46z"/>', k: '<path d="M20 78c0-18-6-40 8-46 8-3 14 0 17 2-6-8-4-22 5-22s11 14 5 22c3-2 9-5 17-2 14 6 8 28 8 46z"/>',
  },
};
const BITS = {
  p: '000000000000|000000000000|000001100000|000011110000|000011110000|000001100000|000001100000|000011110000|000011110000|000111111000|001111111100|000000000000',
  r: '000000000000|001101101100|001111111100|001111111100|000111111000|000111111000|000111111000|000111111000|001111111100|011111111110|011111111110|000000000000',
  n: '000000100000|000011110000|000111111000|001101111100|011111111100|011101111100|000001111100|000011111000|000111111000|001111111100|011111111110|000000000000',
  b: '000001100000|000001100000|000011110000|000111011000|000110111000|000111111000|000011110000|000001100000|000011110000|001111111100|011111111110|000000000000',
  q: '010001100010|011001100110|011101101110|011111111110|001111111100|001111111100|000111111000|000011110000|000111111000|001111111100|011111111110|000000000000',
  k: '000001100000|000111111000|000001100000|011101101110|111111111111|111111111111|011111111110|001111111100|000111111000|001111111100|011111111110|000000000000',
};
const pixels = c => `<path d="${BITS[c].split('|').map((r, y) => [...r].map((v, x) => (v === '1' ? `M${8 + x * 7} ${7 + y * 7.4}h7.2v7.6h-7.2z` : '')).join('')).join('')}"/>`;
// Where the face sits on each classic piece: x, y, radius, top.
const HEAD = { p: [50, 33, 13, 19], r: [50, 37, 15, 19], n: [45, 32, 11, 14], b: [50, 38, 12, 9], q: [50, 46, 13, 15], k: [50, 44, 15, 6] };
const JHEAD = { p: [50, 50, 14, 32], r: [50, 48, 15, 22], n: [44, 40, 12, 14], b: [50, 48, 13, 12], q: [50, 54, 15, 15], k: [50, 52, 16, 12] };

const eye = (x, y, r, look = 0) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#222" stroke-width="1.5"/><circle cx="${x + look}" cy="${y + r * .25}" r="${r * .5}" fill="#111"/>`;
const EXTRA = {
  horns: ([x, y, r]) => `<g fill="#d9c7a0" stroke="#2a0808" stroke-width="2"><path d="M${x - r + 3} ${y - 6}q-15-3-13-22 5 11 18 12z"/><path d="M${x + r - 3} ${y - 6}q15-3 13-22-5 11-18 12z"/></g>`,
  evil: ([x, y]) => `<g fill="#ffdf3d"><path d="M${x - 10} ${y - 3}l8 5-7 2zM${x + 10} ${y - 3}l-8 5 7 2z"/></g><path d="M${x - 6} ${y + 8}l3 3 3-3 3 3 3-3" fill="none" stroke="#ffdf3d" stroke-width="1.8"/>`,
  tail: () => '<path d="M70 82q22 2 18-18" fill="none" stroke="#b3120c" stroke-width="3.5"/><path d="M88 54l6 12H81z" fill="#b3120c"/>',
  halo: ([x, , , t]) => `<ellipse cx="${x}" cy="${Math.max(6, t - 5)}" rx="17" ry="4.5" fill="none" stroke="#c98a00" stroke-width="5"/><ellipse cx="${x}" cy="${Math.max(6, t - 5)}" rx="17" ry="4.5" fill="none" stroke="#ffe680" stroke-width="3"/>`,
  googly: ([x, y, r]) => eye(x - r * .48, y, r * .45, 1.5) + eye(x + r * .48, y, r * .45, -1),
  smile: ([x, y, r]) => `<path d="M${x - r * .5} ${y + r * .65}q${r * .5} ${r * .6} ${r} 0" fill="none" stroke="#111" stroke-width="2.2"/>`,
  cyclops: ([x, y, r]) => eye(x, y, r * .7) + `<path d="M${x - 6} ${y + r + 1}h12" stroke="#111" stroke-width="2"/>`,
  shades: ([x, y, r]) => `<path d="M${x - r - 3} ${y - 4}h${2 * r + 6}l-2 4q-2 7-${r * .55} 7-5 0-5-7h-4q0 7-5 7-${r * .55} 0-${r * .5}-7z" fill="#0b0b0f" stroke="#555" stroke-width=".8"/><path d="M${x - r + 2} ${y - 1}l4 4" stroke="#fff" stroke-opacity=".7" stroke-width="1.6"/>`,
  stache: ([x, y]) => `<path d="M${x} ${y + 5}c-4-5-9 0-15-3 2 9 11 9 15 5 4 4 13 4 15-5-6 3-11-2-15 3z" fill="#3a1d0c" stroke="#1a0b04"/>`,
  party: ([x, , , t]) => `<path d="M${x - 11} ${t + 5}L${x} ${t - 17}l11 22z" fill="#ff4f8b" stroke="#222" stroke-width="1.5"/><path d="M${x - 7} ${t - 3}l12 5M${x - 4} ${t - 10}l7 4" stroke="#ffe14d" stroke-width="3"/><circle cx="${x}" cy="${t - 17}" r="4" fill="#4dd2ff"/>`,
  santa: ([x, , , t]) => `<path d="M${x - 13} ${t + 4}q6-24 26-17l5 12-9-6 5 11z" fill="#d6202a" stroke="#5c0a10"/><rect x="${x - 15}" y="${t + 1}" width="30" height="7" rx="3.5" fill="#fff"/><circle cx="${x + 18}" cy="${t}" r="4.5" fill="#fff"/>`,
  cat: ([x, y, r]) => `<g stroke="#222" stroke-width="1.5"><path d="M${x - r} ${y - 6}l1-15 11 8zM${x + r} ${y - 6}l-1-15-11 8z" fill="#ffb3c7"/><path d="M${x - 4} ${y + 6}h-15M${x - 4} ${y + 8}l-14 4M${x + 4} ${y + 6}h15M${x + 4} ${y + 8}l14 4"/></g><path d="M${x - 2.5} ${y + 3}h5l-2.5 3z" fill="#ff6f91"/>`,
  antenna: ([x, , , t]) => `<path d="M${x} ${t + 3}v-13" stroke="#444" stroke-width="2.5"/><circle cx="${x}" cy="${t - 12}" r="4.5" fill="#ff3b3b"><animate attributeName="fill" values="#ff3b3b;#5b0000;#ff3b3b" dur="1s" repeatCount="indefinite"/></circle>`,
  visor: ([x, y, r]) => `<rect x="${x - r}" y="${y - 5}" width="${2 * r}" height="9" rx="4" fill="#0a1a22"/><circle cx="${x}" cy="${y - .5}" r="3" fill="#35f0ff"><animate attributeName="cx" values="${x - r + 5};${x + r - 5};${x - r + 5}" dur="2s" repeatCount="indefinite"/></circle>`,
  patch: ([x, y, r]) => `<path d="M${x - r - 1} ${y - 8}L${x + r + 1} ${y + 2}" stroke="#111" stroke-width="2.5"/><circle cx="${x + r * .4}" cy="${y - 1}" r="5.5" fill="#111"/>${eye(x - r * .5, y, 4)}`,
  bandana: ([x, , r, t]) => `<path d="M${x - r - 2} ${t + 9}q${r + 2}-18 ${2 * r + 4} 0z" fill="#c22026" stroke="#4b0a0c"/><g fill="#fff"><circle cx="${x - 5}" cy="${t + 4}" r="1.7"/><circle cx="${x + 5}" cy="${t + 4}" r="1.7"/></g>`,
  mask: ([x, y, r]) => `<rect x="${x - r - 1}" y="${y - 6}" width="${2 * r + 2}" height="11" rx="4" fill="#e3b98f"/><path d="M${x - 9} ${y - 2}l7 2M${x + 9} ${y - 2}l-7 2" stroke="#111" stroke-width="2.6"/><path d="M${x + r} ${y - 1}l13-5-2 6 4 5z" fill="#c22026"/>`,
  fangs: ([x, y, r]) => `<g fill="#e01b2f"><circle cx="${x - r * .4}" cy="${y - 2}" r="2.6"/><circle cx="${x + r * .4}" cy="${y - 2}" r="2.6"/></g><path d="M${x - 6} ${y + 6}h12l-2 6-2-5h-4l-2 5z" fill="#fff" stroke="#222" stroke-width=".7"/>`,
  bones: ([x, y, r]) => `<g fill="#111"><circle cx="${x - r * .42}" cy="${y - 1}" r="4"/><circle cx="${x + r * .42}" cy="${y - 1}" r="4"/><path d="M${x} ${y + 3}l2 4h-4z"/></g><path d="M38 64h24M40 71h20" stroke="#111" stroke-opacity=".7" stroke-width="2.5"/>`,
  wrap: () => '<g stroke="#8a7a58" stroke-opacity=".75" stroke-width="2" fill="none"><path d="M36 30l30 6M34 42l32-6M36 52l28 5M36 66l32-6M32 74l36 1"/></g>',
  crystal: () => '<path d="M50 16L36 50l14 28 14-28zM36 50h28M50 16v62" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="1.6"/>',
  circuit: () => '<g fill="none" stroke="#3dffb0" stroke-width="1.8"><path d="M44 78V62l-6-6M56 78V58l7-7M50 78V48"/><circle cx="37" cy="55" r="2.2"/><circle cx="64" cy="50" r="2.2"/><circle cx="50" cy="46" r="2.2"/></g>',
  leaf: ([x, , , t]) => `<path d="M${x} ${t + 4}q-2-9 4-13 12-2 14 4-8 8-18 9z" fill="#4caf3d" stroke="#1d5a18"/>`,
  bow: ([x, y, r]) => `<path d="M${x} ${y + r + 3}l-12-6v12zM${x} ${y + r + 3}l12-6v12z" fill="#ff3d7f" stroke="#7a0f38"/><circle cx="${x}" cy="${y + r + 3}" r="3" fill="#ff9dc0"/>`,
  snowcap: ([x, , r, t]) => `<path d="M${x - r} ${t + 9}q2-14 ${r}-14t${r} 14q-4 5-7 0-4 6-7 0-4 5-7 0-4 4-${2 * r - 21} 0z" fill="#fff" stroke="#9cc4dc"/>`,
};
const BEHIND = {
  wings: () => ['', 'transform="matrix(-1 0 0 1 100 0)"'].map(t => `<path ${t} d="M44 52C30 30 12 24 3 28c-2 10 3 16 9 18-4 1-6 3-5 6 4 6 10 7 14 7-2 2-2 4 0 6 8 4 18 0 23-5z" fill="#fff" stroke="#c4a24a" stroke-width="2"/>`).join(''),
  batwings: () => ['', 'transform="matrix(-1 0 0 1 100 0)"'].map(t => `<path ${t} d="M42 56C32 34 16 24 2 24c4 8 3 14 1 20 7-2 11 1 13 7 4-3 9-2 12 4 4-2 9-2 14 1z" fill="#4d0c14" stroke="#1a0205" stroke-width="2"/>`).join(''),
  fire: (h, col) => `<g fill="${col[0]}"><path d="M12 92Q8 66 24 50q-2 14 8 18-2-26 16-42-2 22 12 30 2-12 10-16-4 16 8 24 8 10 8 28z"><animate attributeName="d" dur=".9s" repeatCount="indefinite" values="M12 92Q8 66 24 50q-2 14 8 18-2-26 16-42-2 22 12 30 2-12 10-16-4 16 8 24 8 10 8 28z;M12 92Q4 70 18 58q4 12 14 8-6-22 22-48-10 26 8 38 8-10 14-18-8 16 4 26 8 10 6 28z;M12 92Q8 66 24 50q-2 14 8 18-2-26 16-42-2 22 12 30 2-12 10-16-4 16 8 24 8 10 8 28z"/></path></g><path fill="${col[1]}" d="M24 92q-2-16 10-26 0 10 8 10 0-16 10-26 0 14 10 22 8-4 8-8 6 14 6 28z"/>`,
  glow: (h, col) => `<ellipse cx="50" cy="55" rx="40" ry="42" fill="${col[0]}" opacity=".35"><animate attributeName="opacity" values=".15;.5;.15" dur="2.2s" repeatCount="indefinite"/></ellipse>`,
};
const BIG = new Set(['halo', 'party', 'santa', 'antenna', 'horns', 'snowcap']); // needs headroom

// id | name | shape | white: top,bottom,outline | black: top,bottom,outline | extras | behind+colours | group
const S = `
classic|Classic|standard|||||Classic
club|Club|classic|#ffffff,#efece0,#10180f|#4d5450,#1d2320,#050805|||Classic
staunton|Boxwood|classic|#f6dba6,#d3a25c,#5a3510|#7a3e22,#3d1a0c,#180802|||Classic
steel|Steel|classic|#ffffff,#9fb0bd,#37444e|#5c6b77,#1f2930,#05080a|||Classic
royal|Royal gold|classic|#fff2b0,#e0a92a,#6b4300|#9c1f3a,#4b0718,#e0a92a|||Classic
jade|Jade and coral|classic|#ffd9cc,#f2806a,#7a2418|#5fb896,#17624a,#04261b|||Classic
ink|Ink and paper|classic|#ffffff,#ffffff,#111111|#111111,#111111,#111111|||Classic
candy|Bubblegum|classic|#ffe3f0,#ff9cc6,#a32a63|#8f6be0,#4a2a9a,#1f0d52|||Classic
ocean|Ocean|classic|#e6fbff,#8bd8ee,#125b78|#1f6f96,#0a2f4a,#02131f|||Classic
geo|Geometric|geo|#ffffff,#eeeeee,#222222|#333333,#222222,#000000|||Classic
geopop|Pop shapes|geo|#ffe66d,#ffb703,#7a4a00|#ff4f79,#c9184a,#4a0318|||Classic
letters|Letters|letter|#ffffff,#f2f2f2,#222222|#333333,#111111,#000000|||Classic
glyph|Book print|glyph|#ffffff,#ffffff,#222222|#222222,#222222,#000000|||Classic
pixel|Pixel|pixel|#ffffff,#d8e6ff,#3b4a7a|#4b3f72,#221a40,#0b0718|||Classic
arcade|Arcade|pixel|#ffe14d,#ff9f1c,#7a2f00|#35d6ff,#1a6fd1,#06224a|||Classic
demonic|Demonic|classic|#ff6b52,#b3120c,#2a0204|#4a1014,#140204,#ff3a1a|horns,evil,tail|fire:#ff5a12,#ffc42e|Epic
angel|Angel|classic|#ffffff,#fff3cf,#9a6c08|#c9d6ee,#7f95c4,#3c4d78|halo|wings:#fff,#fff|Epic
fallen|Fallen angel|classic|#f3eaf5,#b9a5c4,#4d3a5c|#3e3550,#15101f,#a07ad0|halo,evil|batwings:#fff,#fff|Epic
archdemon|Archdemon|classic|#ffb86b,#d9480f,#3d0f00|#2d2036,#0b0610,#b14bff|horns,evil|batwings:#fff,#fff|Epic
hellfrost|Frost demon|classic|#e8fbff,#7fd0f2,#0b4568|#1c4f7a,#071d33,#7fe3ff|horns,evil|fire:#2a9df4,#c5f3ff|Epic
phoenix|Phoenix|classic|#fff0a8,#ff9a1f,#8a2a00|#b3261a,#4a0808,#ffb02e||fire:#ff7a1a,#ffe37a|Epic
vampire|Vampire|classic|#f7eef0,#cbb3bb,#5a1026|#3b2230,#12060d,#c2183a|fangs|batwings:#fff,#fff|Epic
ninja|Ninja|classic|#f2f2f2,#b9bec4,#333a42|#33363d,#101216,#000000|mask||Epic
samurai|Red ronin|classic|#ffe9d1,#e0a878,#6b2c12|#8e1c22,#3a0509,#120102|mask,horns||Epic
robot|Robots|classic|#f2f7fa,#a9bcc8,#344955|#566570,#1f2a31,#070b0d|visor,antenna||Epic
cyborg|Cyborg|classic|#d9e2e8,#8a9ba6,#24323a|#23323b,#0a1216,#3dffb0|circuit,visor||Epic
crystal|Crystal|classic|#f3fdff,#a8e6f5,#2c8aa3|#7a5bd0,#2c1470,#120540|crystal|glow:#9ae9ff,#fff|Epic
ghost|Ghosts|jelly|#ffffff,#dfe8f5,#8397b5|#5d5a86,#26234a,#0d0b24|googly|glow:#c6dcff,#fff|Epic
skeleton|Skeletons|classic|#fffdf2,#ddd6bd,#4b442c|#6a6472,#2c2833,#0a090d|bones||Epic
mummy|Mummies|classic|#f7edcf,#d2bf8c,#6b5a30|#8d7c5a,#4a3e28,#1c160b|wrap,googly||Epic
toxic|Toxic|jelly|#eaff8a,#a4d930,#3d5a05|#4c7a1a,#1a3305,#0a1602|cyclops|glow:#c8ff3d,#fff|Epic
neon|Neon outline|classic|#1b2340,#1b2340,#58f0ff|#2a1030,#2a1030,#ff4fd8||glow:#7a8cff,#fff|Epic
gold|Solid gold|classic|#fff8d0,#ffce3a,#8a5a00|#b98a1a,#6b4a00,#2e1e00|crystal||Epic
googly|Googly eyes|classic|#ffffff,#ece6da,#2b2320|#5a524d,#25201d,#000000|googly||Funny
jelly|Jelly friends|jelly|#ffe3ee,#ff9dbd,#a8325e|#8ad6e8,#2b8aa8,#0b4358|googly,smile||Funny
cyclops|Cyclops|jelly|#ffe9a8,#ffc13d,#8a5a00|#9a7ae0,#4a2a9a,#1f0d52|cyclops||Funny
cool|Too cool|classic|#ffffff,#ece6da,#2b2320|#5a524d,#25201d,#000000|shades,smile||Funny
stache|Gentlemen|classic|#ffe9d1,#e9bd92,#6b3a1a|#7a5238,#3a2113,#160a04|googly,stache||Funny
pirates|Pirates|classic|#fff0d9,#e6bd8a,#5a3010|#6d4a35,#2f1b10,#0f0703|bandana,patch||Funny
cats|Cats|jelly|#fff4e6,#ffc999,#8a4a1c|#6b6672,#2d2a33,#0d0c10|googly,cat||Funny
potato|Potatoes|jelly|#f0d9a8,#cfa563,#6b4a1a|#8a6236,#4a3014,#1f1205|googly,smile,leaf||Funny
party|Party time|jelly|#fff3b8,#ffd23f,#8a6100|#7fc4ff,#2a6fc9,#0b2c5c|party,googly,smile||Funny
santa|Santa squad|classic|#ffffff,#f0e4e0,#7a2a2a|#3f7a4c,#174023,#05180b|santa,googly||Funny
snowmen|Snow crew|jelly|#ffffff,#e0f1fb,#5a93b5|#7a9fc4,#34587f,#10273f|snowcap,googly,smile||Funny
fancy|Fancy bows|jelly|#fff0f6,#ffc2da,#a8325e|#c7a3e8,#6d3fa8,#2c0f52|googly,bow||Funny
aliens|Aliens|jelly|#dcffd0,#8be06a,#2c6b16|#8f8ae8,#3a349a,#120f42|cyclops,antenna||Funny
zoo|Zoo|emoji|🐥🦒🐘🐎🦚🦁|🐭🦛🦏🦓🐆🐻|||Funny
fastfood|Fast food|emoji|🍟🌭🥪🌮🍕🍔|🍪🥨🥓🌯🍩🍗|||Funny
sea|Under the sea|emoji|🐟🐠🐬🐡🧜🐳|🦐🦀🦈🐢🐙🐋|||Funny
farm|Farm|emoji|🐣🐓🐑🐴🐄🧑‍🌾|🐇🦆🐐🫏🐖🐂|||Funny
fruit|Fruit salad|emoji|🍒🍐🍌🍋🍓🍍|🫐🥝🍇🍏🍑🍉|||Funny
veggie|Veggies|emoji|🫛🥕🥒🌽🥦🥑|🫘🧅🌶️🥔🍆🎃|||Funny
faces|Big mood|emoji|🙂😎🤓🤪🥰🤩|😐🥱🤨😜😡🤯|||Funny
toilet|Bathroom|emoji|🧻🚪🪥🧽🛁🚽|💩🧱🪠🧼🚿👑|||Funny
sports|Sports|emoji|⚾🥅🏓🛹⚽🏆|🎾🏒🏸🛼🏀🥇|||Funny
space|Space trip|emoji|⭐🛰️☄️🚀🌍🌞|🌑🔭🌠🛸🪐👽|||Funny
spooky|Spooky|emoji|🦇🏚️🧹🐈‍⬛🧙🧛|🕷️⚰️🕸️🐺👻🎃|||Funny
dino|Dinosaurs|emoji|🥚🌋🦎🦕🐊🦖|🪨🌴🐍🐢🦴🐉|||Funny
office|Office life|emoji|📎🗄️✏️🖱️💻🧑‍💼|📌🖨️🖊️⌨️📱☕|||Funny
weather|Weather|emoji|💧🌈🌤️🌬️❄️☀️|🌧️🌫️⛅🌪️⚡🌙|||Funny
music|The band|emoji|🎵🥁🎷🎸🎤🎹|🎶📻🎺🪕🎧🎻|||Funny`;
export const PIECES = S.trim().split('\n').map(l => { const [id, name, shape, w, b, ex, back, group] = l.split('|'); return { id, name, shape, w, b, ex: ex ? ex.split(',') : [], back, group }; });
export const piecesById = id => PIECES.find(p => p.id === id) || PIECES[0];
export const isAnimated = s => /^(fire|glow)/.test(s.back) || s.ex.some(e => e === 'antenna' || e === 'visor');

// The special pieces have one shape, in the colours of every style.
const SPECIAL = {
  a: SHAPES.classic.q + '<g class="dk" transform="translate(35.5 53) scale(.27)"><path d="M33 78c0-16 15-22 14-32-7 4-14 8-20 6-6-3-7-8-3-13 6-7 9-13 16-18l1-11 9 7c19 2 27 23 24 61z"/></g>',
  g: '<path d="M40 79c-9-4-11-13-7-22 3-8 8-13 9-21l-9 1c-6 0-8-6-4-9l8-6-4-13c6 1 9 5 11 10l3-10c5 4 6 10 4 15 6 5 7 12 7 18 9 6 14 15 13 25 6 3 10 0 12-6l6 2c-2 11-10 17-21 14l-3 2z"/><path class="ln" d="M47 47l-8 7M57 58c-6 4-8 10-6 17"/><circle class="dk" cx="41" cy="27" r="2.6"/>',
  h: '<path d="M37 45C29 31 28 14 35 9c7 3 10 17 10 29h10c0-12 3-26 10-29 7 5 6 22-2 36 10 7 11 24 1 33H36c-10-9-9-26 1-33z"/><path class="ln" d="M37 18c2 7 3 13 3 20M63 18c-2 7-3 13-3 20M50 64v5M50 69l-5 3M50 69l5 3"/><circle class="dk" cx="43" cy="55" r="3"/><circle class="dk" cx="57" cy="55" r="3"/>',
  c: '<path d="M30 79l1-22c-6 3-8 9-9 15l-4-1c0-10 4-17 11-20 1-9 5-14 9-14 5 0 6 8 9 8s4-8 9-8c5 0 7 7 9 11 3-5 3-12 2-20l-8 1c-5 0-6-6-2-8l9-5 1-6 5 4c8 1 10 7 10 14 0 15-2 26-11 33l1 18h-8l-2-15c-6 2-13 2-19 0l-4 15z"/><path class="ln" d="M36 47c3 4 7 5 11 5s9-1 12-5"/><circle class="dk" cx="70" cy="20" r="2.4"/>',
};
const graphemes = s => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].map(x => x.segment);
const cache = new Map();
// Returns a data: URI. `c` is a FEN letter: upper case is white.
export function pieceImage(id, c, motion = true) {
  const key = id + c + motion;
  if (cache.has(key)) return cache.get(key);
  const s = piecesById(id), white = c === c.toUpperCase(), t = c.toLowerCase();
  let out;
  if (SPECIAL[t]) {
    const [a, b, o] = s.shape === 'standard' ? (white ? ['#ffffff', '#ffffff', '#000000'] : ['#111111', '#111111', '#000000']) : s.shape === 'emoji' ? (white ? ['#fffdf5', '#f0e6cc', '#5a4a30'] : ['#3a3244', '#2a2430', '#f5c04a']) : (white ? s.w : s.b).split(',');
    const dark = [1, 3, 5].reduce((n, i) => n + parseInt(a.slice(i, i + 2), 16), 0) < 330, line = dark ? '#ffffff' : o;
    out = `<style>.ln{fill:none;stroke:${line};stroke-opacity:.8}.dk,.dk path{fill:${line};stroke:none}</style><defs><linearGradient id="g" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><g fill="url(#g)" stroke="${o}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${SPECIAL[t]}${BASE}</g>`;
  } else if (s.shape === 'standard') out = `<g transform="scale(2.5)">${STANDARD[c]}</g>`;
  else if (s.shape === 'emoji') {
    const e = graphemes(white ? s.w : s.b)['prbnqk'.indexOf(t)];
    const crown = { k: 'M35 15l5 8 10-12 10 12 5-8v14H35z', q: 'M38 17l6 6 6-9 6 9 6-6v11H38z' }[t];
    out = `<circle cx="50" cy="54" r="${t === 'p' ? 32 : 39}" fill="${white ? '#fffdf5' : '#2a2430'}" stroke="${white ? '#8a7a5a' : '#f5c04a'}" stroke-width="3.5"/><text x="50" y="${t === 'p' ? 69 : 72}" font-size="${t === 'p' ? 40 : 50}" text-anchor="middle">${e}</text>${crown ? `<path d="${crown}" fill="#ffd23f" stroke="#7a4a00" stroke-width="1.5" transform="translate(0 -9)"/>` : ''}<g transform="translate(${t === 'p' ? 76 : 82} 84)"><circle r="12" fill="${white ? '#2b2320' : '#f5c04a'}"/><text y="6" font-size="17" font-weight="900" font-family="Arial,sans-serif" text-anchor="middle" fill="${white ? '#fff' : '#2a2430'}">${t.toUpperCase()}</text></g>`;
  } else {
    const [a, b, o] = (white ? s.w : s.b).split(','), H = (s.shape === 'jelly' ? JHEAD : HEAD)[t];
    const lum = parseInt(a.slice(1, 3), 16) + parseInt(a.slice(3, 5), 16) + parseInt(a.slice(5, 7), 16);
    const detail = lum < 330 ? '#ffffff' : o;
    let body;
    if (s.shape === 'letter' || s.shape === 'glyph') {
      const ch = s.shape === 'letter' ? t.toUpperCase() : { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }[t] + '\uFE0E';
      body = `<text x="50" y="${s.shape === 'letter' ? 80 : 82}" font-size="${s.shape === 'letter' ? 84 : 92}" font-weight="900" text-anchor="middle" font-family="${s.shape === 'letter' ? 'Arial Black,Arial,sans-serif' : 'Segoe UI Symbol,Apple Symbols,DejaVu Sans,sans-serif'}" paint-order="stroke" stroke-width="7">${ch}</text>`;
    } else if (s.shape === 'pixel') body = pixels(t).replace(/^<path/, '<path stroke-width="7"');
    else body = SHAPES[s.shape][t] + BASE;
    const [bk, cols] = s.back ? s.back.split(':') : [];
    const front = s.shape === 'classic' || s.shape === 'jelly' ? s.ex.map(e => EXTRA[e](H)).join('') : '';
    const lit = s.shape === 'classic' || s.shape === 'jelly', big = s.ex.some(e => BIG.has(e));
    out = `<style>.ln{fill:none;stroke:${detail};stroke-opacity:.75}.dk{fill:${detail};stroke:none}</style><defs><linearGradient id="g" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>${lit ? `<clipPath id="c">${body.replace(/<(path|circle) class="(ln|dk)"[^>]*>/g, '')}</clipPath>` : ''}</defs>${bk ? BEHIND[bk](H, cols.split(',')) : ''}<g ${big ? 'transform="translate(9 17) scale(.82)"' : ''}><g fill="url(#g)" stroke="${o}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"${s.shape === 'pixel' ? ' paint-order="stroke"' : ''}>${body}</g>${lit ? `<g clip-path="url(#c)"><path d="M54 0C70 22 50 34 57 50 64 66 60 80 48 96H100V0z" fill="#000" opacity="${lum < 330 ? .3 : .17}"/><path d="M41 20Q34 30 38 40M43 52Q42 66 33 76M27 87H46" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="${lum < 330 ? .22 : .75}"/></g><g fill="none" stroke="${o}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</g>` : ''}${front}</g>`;
  }
  if (!motion) out = out.replace(/<animate[^>]*\/>/g, '');
  const uri = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${out}</svg>`);
  cache.set(key, uri);
  return uri;
}
