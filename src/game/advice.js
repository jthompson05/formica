// What broke a shield, said in words, and one honest hint about how to get past it.
export const said = c => c === 'fell' ? 'You fell from the path' : `You were ${c}`;
export const brief = c => c === 'fell' ? 'Fell from the path' : c[0].toUpperCase() + c.slice(1);
const TIPS = [
  [/raindrop/, 'A dark, rippling patch on the ground shows where the next drop will land. It tightens just before the hit, so step off it early.'],
  [/by the tap|hot oil|acorn|falling ember/, 'The patch on the ground shows where it will land. Step off before the patch tightens.'],
  [/^fell/, 'Jump late, right at the edge. For wide gaps, run first and hold the jump to go higher.'],
  [/swept away/, 'Deep water carries an ant off at once. Wait for the next leaf or stone to drift close, then jump.'],
  [/weaver/, 'The weaver can\'t be squashed. Keep a rock between you and it, spray acid to stun it, then run past.'],
  [/bitten by a spider/, 'Spiders on a thread climb back up after each drop, so go past while they climb. The ones that walk can be stunned with acid.'],
  [/beetle|wasp|fire ant|water strider/, 'Spray acid to stun it and walk past, or squash it by landing on top.'],
  [/antlion/, 'The sand slides towards the jaws in the middle. Keep running across the slope and jump out early.'],
  [/thorn/, 'Thorns never move. Go around them, and jump only when there is clear ground to land on.'],
  [/dung ball|fruit|tumbleweed|bearing/, 'They roll down straight lanes. Stand between two lanes and move on as one goes by.'],
  [/hot coal/, 'The coals breathe. Cross while the crust is dark and leave before it brightens.'],
  [/jet of flame|steam|spores/, 'It comes in steady bursts. Wait for one to end, then go straight through.'],
  [/spark/, 'The spark stops for a moment after each burst. Cross then.'],
  [/saw blade/, 'The blade slides from side to side. Cross behind it, never ahead of it.'],
  [/swatted|chopped|pressed flat|hammered|burning log|^crushed$/, 'It comes down on a steady beat. Go under just as it starts to lift.'],
  [/whisked/, 'The whisk turns at one speed. Follow close behind an arm, or jump over it.'],
  [/tea bag|spanner/, 'It swings to a steady beat. Cross right after it has passed you.'],
  [/mousetrap/, 'The trap snaps a moment after you step on it. Keep moving and never stop on the board.'],
  [/wildfire/, 'Don\'t stop and don\'t turn back. Keep running and jump early.'],
  [/Matriarch|silk|brood|Blatta|hot fat|^fried|swarm|counter|Ironclad|bolt|pincers|Reaper|wind|Pyraxis|claws|eruption|flames|ring of fire|scorched/, 'Every boss attack is marked on the ground first. Step out of the mark, then jump on the boss\'s back while it is stunned.'],
];
export const advice = c => (TIPS.find(([r]) => r.test(c)) || [0, 'Watch it go through one full turn before you move.'])[1];
