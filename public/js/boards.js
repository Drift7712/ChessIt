// Board styles: id | name | light | dark | frame | texture | animation | group
// Animations are drawn by fx.js.
const L = `
classic|Classic|#f0d9b5|#b58863|#5b3a22|wood||Classic
tourney|Club green|#ebecd7|#6f8f56|#22301c|||Classic
walnut|Walnut|#d9b88a|#7a4a2b|#3b2010|wood||Classic
ebony|Ebony|#c9bda8|#3d3430|#1d1715|wood||Classic
marble|Marble|#f2f2f0|#9aa3ab|#4e565d|marble||Classic
newspaper|Newspaper|#f4f1ea|#bdb8ad|#2b2b2b|lines||Classic
blueprint|Blueprint|#3f6fb5|#2a539a|#173a78|grid||Classic
slate|Slate|#c3ccd3|#6d7f8d|#33414c|||Classic
sand|Desert sand|#f3dfb4|#d19a55|#8a5a24|dots||Classic
mint|Mint|#e3f7ec|#7cc4a0|#2f7a58|||Classic
lavender|Lavender|#ece4f7|#a58acb|#57407c|||Classic
bubblegum|Bubblegum|#ffe3ef|#ff8fb8|#c43f74|dots||Classic
sky|Clear sky|#e4f4ff|#79bfee|#2876ab|||Classic
coffee|Coffee|#ead7c0|#8c6546|#432b1a|dots||Classic
demonic|Demonic|#7a1512|#2a0506|#120102|cracks|flames|Epic
angel|Angel|#fffdf3|#f2d98a|#d9b13b|marble|rays|Epic
hellfrost|Hellfrost|#9fd4f0|#12395e|#061a30|cracks|blueflames|Epic
volcano|Volcano|#6b4038|#2c1a1a|#e2470f|cracks|embers|Epic
dragon|Dragon lair|#c9a227|#4a1f14|#200b06|scales|embers|Epic
thunder|Thunderstorm|#8fa1bd|#33415f|#141c30|clouds|lightning|Epic
galaxy|Galaxy|#5a4b9e|#1d1645|#0a0724|nebula|stars|Epic
aurora|Aurora|#3b6f78|#123440|#06181f||aurora|Epic
matrix|The Code|#0f3d1c|#04160a|#000000|grid|matrix|Epic
graveyard|Graveyard|#8b9a8a|#3a463c|#161d18|cracks|ghosts|Epic
vampire|Vampire castle|#b9a3ad|#5a1026|#22040d|brick|bats|Epic
shadow|Shadow realm|#4a4456|#1a1722|#050408|nebula|smoke|Epic
royal|Royal gold|#fbe7a1|#8f1d2c|#5a0c18|diamond|sparkle|Epic
phoenix|Phoenix|#ffc46b|#c0392b|#5e1208|scales|flames|Epic
abyss|Deep ocean|#4fa3b8|#0d3b55|#041c2c||bubbles|Nature
waves|High seas|#bfe9f2|#3f9fc4|#125a7a||waves|Nature
winter|Winter|#f5fbff|#a9cbe2|#5788a8||snow|Nature
blossom|Cherry blossom|#fff0f3|#eaa3b5|#8c4358||petals|Nature
autumn|Autumn|#f6dfb0|#c2703a|#6d3114|wood|leaves|Nature
jungle|Jungle|#b9d58a|#3f7a3a|#1b3d1c|scales|fireflies|Nature
meadow|Meadow|#d9efa0|#7bb342|#3d6b1c|dots|petals|Nature
rainy|Rainy day|#c8d3da|#7a8d99|#3c4a54||rain|Nature
sunset|Sunset|#ffd6a0|#e0724f|#7a2a45||fireflies|Nature
glacier|Glacier|#e6fbff|#7fcbe0|#2e7f99|cracks|snow|Nature
toxic|Toxic swamp|#c6e05a|#4d6b1e|#1f2f0a|cracks|slime|Nature
pizza|Pizza party|#ffe08a|#e2582f|#8f3a14|dots|pizza|Funny
duck|Rubber ducks|#fff3b0|#58b9d9|#1f7a99||ducks|Funny
toilet|Royal flush|#ffffff|#a8c8d8|#5c7f91|brick|rolls|Funny
cow|Moo|#ffffff|#4a4040|#e58fa0|cow||Funny
cheese|Say cheese|#ffe680|#f2b632|#b97912|cheese|mice|Funny
burger|Burger time|#f7c873|#8a4b22|#3f8a2e|dots|burgers|Funny
taco|Taco night|#ffe2a3|#d9853b|#a03518||tacos|Funny
socks|Lost socks|#e8e4f5|#f08a6c|#5b4a8a|stripes|socks|Funny
homework|Homework|#ffffff|#dbe9f7|#d94a4a|paper|aplus|Funny
banana|Bananas|#fff6b8|#f4cf3a|#7a5a12||bananas|Funny
cats|Cat takeover|#ffe9d6|#e79a62|#7a4526|paws|cats|Funny
emojis|Big mood|#fff2c2|#ffb347|#b5541c|dots|moods|Funny
disco|Disco|#ff7ac6|#5b3fd1|#24105e||disco|Party
confetti|Birthday|#fff7e8|#ffb4c8|#d1477a|dots|confetti|Party
love|Valentine|#ffe4ea|#e8577e|#8c1f42||hearts|Party
spooky|Halloween|#ffb25c|#4b2a63|#1c0d28|webs|bats|Party
xmas|Christmas|#f5f5ef|#b3282d|#1c5a34|stripes|snow|Party
newyear|New Year|#d9d3a8|#2b2f57|#12142e|diamond|fireworks|Party
arcade|Arcade|#ff5fa2|#1f9fb8|#1a1040|pixel|stars|Party
candy|Candy land|#ffd9ec|#8fdcd2|#e0518d|stripes|candy|Party
money|Millionaire|#dcebc8|#4f8a5b|#1d4a2a|diamond|money|Party`;
export const BOARDS = L.trim().split('\n').map(l => { const [id, name, light, dark, frame, tex, fx, group] = l.split('|'); return { id, name, light, dark, frame, tex, fx, group }; });
export const boardById = id => BOARDS.find(b => b.id === id) || BOARDS[0];

// Textures lie over the squares. Each is [css background, size].
const svg = (w, h, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;
const T = {
  wood: [svg(400, 400, "<filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.012 .22' numOctaves='4' seed='7'/><feColorMatrix values='0 0 0 0 .2 0 0 0 0 .09 0 0 0 0 .02 0 0 0 1.5 -.62'/></filter><rect width='400' height='400' filter='url(%23f)' opacity='.26'/>".replace('%23', '#')), '100% 100%'],
  marble: [svg(300, 300, "<g fill='none' stroke='#556' stroke-opacity='.16'><path stroke-width='2' d='M0 60q80-30 130 30t170-20M40 300q30-90 110-100t150-80'/><path d='M0 190q90 20 120-40t180-90M200 300q0-60 100-80M60 0q10 50 90 70'/></g>"), '50% 50%'],
  lines: [svg(100, 60, "<g fill='#222' fill-opacity='.13'><path d='M8 8h84v3H8zM8 17h76v3H8zM8 26h84v3H8zM8 35h60v3H8zM8 44h84v3H8zM8 53h70v3H8z'/></g>"), '12.5% 6.25%'],
  grid: [svg(40, 40, "<path d='M0 0h40v40' fill='none' stroke='#fff' stroke-opacity='.18'/>"), '3.125% 3.125%'],
  dots: [svg(40, 40, "<circle cx='10' cy='12' r='2.5' fill-opacity='.09'/><circle cx='30' cy='30' r='2' fill-opacity='.09'/>"), '6.25% 6.25%'],
  cracks: [svg(200, 200, "<g fill='none' stroke='#000' stroke-opacity='.32' stroke-width='2'><path d='M20 0l14 30-10 26 26 22-6 30M34 30l30 8M200 60l-34 16-12 30 14 24-22 40M166 76l-20-22M60 200l10-34 34-12 8-26'/></g>"), '37.5% 37.5%'],
  scales: [svg(40, 40, "<g fill='none' stroke='#000' stroke-opacity='.18' stroke-width='2'><path d='M0 0a20 20 0 0 0 40 0M-20 20a20 20 0 0 0 40 0M20 20a20 20 0 0 0 40 0'/></g>"), '6.25% 6.25%'],
  clouds: [svg(200, 100, "<g fill='#fff' fill-opacity='.09'><ellipse cx='50' cy='40' rx='44' ry='15'/><ellipse cx='74' cy='28' rx='26' ry='16'/><ellipse cx='154' cy='78' rx='40' ry='13'/></g>"), '50% 25%'],
  nebula: ['radial-gradient(circle at 25% 30%,rgba(255,110,200,.28),transparent 38%),radial-gradient(circle at 75% 65%,rgba(90,180,255,.26),transparent 40%)', '100% 100%'],
  brick: [svg(80, 40, "<path d='M0 0h80M0 20h80M20 0v20M60 20v20' stroke='#000' stroke-opacity='.16' stroke-width='2'/>"), '12.5% 6.25%'],
  diamond: [svg(40, 40, "<path d='M20 4l16 16-16 16L4 20z' fill='none' stroke='#fff' stroke-opacity='.25' stroke-width='1.5'/>"), '6.25% 6.25%'],
  cow: [svg(300, 300, "<g fill='#1a1212' fill-opacity='.26'><path d='M30 40q40-30 60 5t-10 45-50-5-0-45zM190 20q50-10 60 30t-40 30-20-60zM120 150q50-10 50 30t-50 40-40-30 40-40zM230 190q40 0 40 40t-50 30 10-70zM20 230q30-20 40 10t-30 40-10-50z'/></g>"), '50% 50%'],
  cheese: [svg(100, 100, "<g fill='#a86a00' fill-opacity='.25'><circle cx='25' cy='28' r='12'/><circle cx='72' cy='60' r='15'/><circle cx='30' cy='78' r='7'/><circle cx='78' cy='16' r='6'/></g>"), '18.75% 18.75%'],
  stripes: ['repeating-linear-gradient(45deg,rgba(255,255,255,.2) 0 1.2%,transparent 1.2% 2.4%)', '100% 100%'],
  paper: [svg(100, 25, "<path d='M0 24h100' stroke='#4a7fc0' stroke-opacity='.4'/>"), '12.5% 3.125%'],
  paws: [svg(100, 100, "<g fill='#5a2c10' fill-opacity='.17'><ellipse cx='50' cy='62' rx='14' ry='11'/><circle cx='32' cy='44' r='6'/><circle cx='44' cy='34' r='6'/><circle cx='58' cy='34' r='6'/><circle cx='69' cy='44' r='6'/></g>"), '25% 25%'],
  webs: [svg(200, 200, "<g fill='none' stroke='#fff' stroke-opacity='.22'><path d='M0 0l200 100M0 0l100 200M0 0l160 160M50 0q0 40-22 50T0 50M100 0q-4 40-45 62T0 100M150 0q0 60-60 100T0 150'/></g>"), '50% 50%'],
  pixel: [svg(40, 40, "<g fill='#fff' fill-opacity='.12'><path d='M0 0h10v10H0zM20 20h10v10H20zM30 0h10v10H30z'/></g>"), '6.25% 6.25%'],
};
export const texture = b => (T[b.tex] ? `${T[b.tex][0]}` : 'none');
export const textureSize = b => (T[b.tex] ? T[b.tex][1] : 'auto');
export const boardVars = b => `--sl:${b.light};--sd:${b.dark};--fr:${b.frame}`;
