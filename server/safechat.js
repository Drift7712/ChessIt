// Two people who do not know each other can type in a lesson, and players can be
// children. So a message only goes through if every word is on this list: chess,
// feelings and small talk, in English and Dutch. Words that help to find, meet or
// contact somebody are left out on purpose (names, places, ages, school, phone...).
// Think twice before adding words.
const WORDS = new Set(`a an the this that these those it its i me my mine you your yours we us our he she him her his they them their and or but if then than so because as of to in on at by for from with without into onto over under up down out off again too also not no yes yeah yep nope ok okay oke maybe
am is are was were be been being do does did done doing have has had having can could will would should must may might let lets dont doesnt didnt cant couldnt wont wouldnt shouldnt isnt arent wasnt im youre thats its ive ill id youll youve theres whats
what why how when which here there now later soon before after first second third last next always never often sometimes still already just only almost very really much many more most less least few some any all both each every other another same different else instead enough
hi hello hey bye goodbye thanks thank thx please sorry welcome good great nice cool awesome amazing perfect excellent super wow haha lol well better best bad worse worst fine right wrong true false easy hard difficult simple strong weak fast slow quick quickly slowly careful safe dangerous free new long short big small open closed ready sure happy fun funny interesting important possible impossible beautiful smart clever brilliant
luck job idea ideas question questions answer help problem reason example way thing things part side sides end start beginning middle moment minute time times turn turns
look looks see saw watch think thought know knew understand understood mean means learn learned teach taught show showed explain say said tell ask try tried tries want need like love hope find found forget forgot remember count check checks wait stop go goes going went come comes coming make makes made take takes took taken give gives gave get gets got put keep keeps leave leaves stay play plays played playing use uses used move moves moved moving begin finish repeat practice practise choose pick click press draw back
chess board boards piece pieces pawn pawns knight knights horse bishop bishops rook rooks tower queen queens king kings square squares file files rank ranks row rows column diagonal diagonals line lines center centre corner edge middle kingside queenside white black light dark green red orange yellow arrow arrows
attack attacks attacked attacking defend defends defended defending defence defense protect protects protected threat threaten threatens capture captures captured trade trades exchange sacrifice gambit trap trick tactic tactics strategy plan plans opening openings endgame middlegame game games match fork forks pin pins pinned skewer discovered double battery mate checkmate stalemate promote promotes promotion castle castles castled castling passant develop develops development develops control controls space tempo material advantage equal winning losing win wins won lose loses lost blunder mistake mistakes inaccuracy hint hints lesson lessons coach student level elo rating beginner hanging blocked block blocks passed isolated doubled backward outpost weakness target king's queen's rook's knight's bishop's opponent enemy
italian spanish french sicilian scandinavian english dutch indian caro kann london vienna scotch slav pirc alekhine benko evans danish stafford alien fried liver ruy lopez queens kings scholars scholar's gambits
one two three four five six seven eight nine ten zero point points
hallo hoi dag doei bedankt dank je jij jou jouw u uw ik mij mijn wij we ons onze hij zij ze het de een en of maar als dan dat dit die deze er hier daar nu straks later eerst laatste volgende altijd nooit soms ook niet geen wel ja nee misschien want omdat dus met zonder van voor naar op in uit bij door onder boven tegen om te aan af terug weer nog meer minder veel weinig alles niets iets
ben bent is zijn was waren heb hebt heeft hebben had kan kun kunt kunnen kon wil wilt willen moet moeten mag mogen zal zullen zou ga gaat gaan doe doet doen gedaan kijk kijkt kijken zie ziet zien denk denkt denken weet weten snap snapt begrijp begrijpt begrijpen leer leert leren speel speelt spelen zet zetten neem neemt nemen pak pakt pakken sla slaat slaan geef geeft geven maak maakt maken probeer proberen wacht stop begin
wat waarom hoe wanneer welke goed goede heel erg mooi leuk super slecht beter beste fout juist makkelijk moeilijk sterk zwak snel traag klaar sorry graag alsjeblieft vraag antwoord hulp idee plan tijd beurt
schaak schaken schaakmat mat pat bord stuk stukken pion pionnen paard paarden loper lopers toren torens dame dames koning koningen veld velden lijn lijnen rij diagonaal midden centrum hoek wit zwart pijl aanval aanvallen verdedig verdedigen verdediging dreiging ruil ruilen offer val truc vork penning rokade rokeren promoveren winnen wint gewonnen verliezen verliest verloren remise partij spel les coach leerling
`.toLowerCase().split(/\s+/).filter(Boolean).map(w => w.replace(/'/g, '')));
// Moves and squares: e4, Nxf7+, exd5, O-O, e8=Q#, e2-e4.
const MOVE = /^(o-o(-o)?|0-0(-0)?|[kqrbnpKQRBNP]?[a-h]?[1-8]?x?-?[a-h][1-8](=?[qrbnQRBN])?)[+#]?$/i;

// The words of a message that are not allowed. Empty means: fine.
export function unsafe(text) {
  const bad = [], parts = text.replace(/[’`´]/g, "'").split(/[\s,.!?:;()"]+/).filter(Boolean); let letters = 0, moves = 0;
  for (const p of parts) {
    if (/^[+\-=<>&]+$/.test(p) || /^[☺-🧿️❤♔-♟]+$/u.test(p)) continue;
    if (MOVE.test(p)) { moves++; continue; }
    const w = p.toLowerCase().replace(/'/g, ''); if (/^[1-9]$/.test(w)) { letters++; continue; }
    if (w.length === 1 && !['a', 'i', 'u'].includes(w)) letters++;
    if (!WORDS.has(w) || w.length === 1 && letters > 2) bad.push(p);
  }
  // Loose digits, letters or number words in a row could spell a phone number or a name.
  const loose = parts.filter(p => /^([1-9]|zero|one|two|three|four|five|six|seven|eight|nine|ten|een|[a-z])$/i.test(p) && !/^[aiu]$/i.test(p)).length;
  if (loose > 3) bad.push('numbers'); if (moves > 12) bad.push('so many squares');
  return [...new Set(bad)];
}

// For things everybody can read, like the name of your own gambit: no contact
// details, no links, no bad words. Moderators can remove the rest.
const RUDE = /(fuck|shit|bitch|cunt|nigg|fagg|retard|whore|slut|porn|penis|vagina|rape|nazi|hitler|kanker|hoer|kut|klootz|mongool|tering|neuk|putain|salope|merde|connard|orospu|amk|siktir|pi[cç]\b)/i;
export function rudeOrPrivate(text) {
  const t = text.toLowerCase(), flat = t.replace(/[013457$@]/g, c => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', $: 's', '@': 'a' })[c]).replace(/[^a-zç ]/g, '');
  if (/https?:|www\.|\.(com|net|org|be|nl|gg|io|me|tv|app)\b|@|\b(discord|insta(gram)?|snap(chat)?|whats ?app|telegram|tiktok|roblox|facebook|paypal|skype|e-?mail)\b/i.test(t)) return 'No links, email addresses or names of other apps, please.';
  if ((t.replace(/\b[a-h][1-8]\b/g, '').match(/\d/g) || []).length > 5) return 'Not so many numbers, please.';
  if (RUDE.test(flat) || RUDE.test(flat.replace(/ /g, ''))) return 'Please use friendly words.';
  return null;
}
