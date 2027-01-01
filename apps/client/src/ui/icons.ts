// Ability and champion icons as inline SVG path markup (24×24 and 48×48 viewBox). Keyed by the ids used in content.

export const ABILITY_ICONS: Record<string, string> = {
  // Efua (line icons of a first draft)
  // A cowrie shell: an oval with its toothed slit.
  cowrie: '<ellipse cx="12" cy="12" rx="6" ry="9"/><path d="M12 5v14M10 8h4M10 11h4M10 14h4M10 17h4"/>',
  // The mask flying, its cloth streaming behind it.
  spiritRush: '<ellipse cx="16" cy="12" rx="4" ry="6"/><path d="M14 11h1.500M17 11h1.500"/><path d="M12 9H3M12 12H1M12 15H4"/>',
  // A cloth gathering at a new place: a dashed way and a folded drape.
  shroud: '<path d="M2 18h7" stroke-dasharray="2 2"/><path d="M12 20c0-8 2-14 5-16 3 2 5 8 5 16-2-1-3-1-5 0-2-1-3-1-5 0z"/>',
  // A mask in the middle, a ring bursting out from it.
  dread: '<ellipse cx="12" cy="12" rx="3" ry="4.500"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  // A circle on the floor, three masks rising out of it.
  maskCircle: '<ellipse cx="12" cy="18" rx="10" ry="4"/><ellipse cx="7" cy="11" rx="2" ry="3"/><ellipse cx="12" cy="8" rx="2" ry="3"/><ellipse cx="17" cy="11" rx="2" ry="3"/>',
  // The Spirit: an oval mask with two slits on a strip of cloth.
  spirit: '<ellipse cx="12" cy="8" rx="5" ry="6.500"/><path d="M9 7h2M13 7h2"/><path d="M9 14v8l3-2 3 2v-8"/>',
  // Two masks side by side: every enemy gets one.
  masquerade: '<ellipse cx="8" cy="11" rx="4.500" ry="6"/><ellipse cx="17" cy="13" rx="4" ry="5.500"/><path d="M6 10h1.500M9 10h1.500M15.500 12h1M18 12h1"/><path d="M4 20h17"/>',
  nagiNeedle: '<path d="M2 22 16 4q5-5 6-1t-2 5ZM18 6l2-2M3 14C0 4 13 12 19 5"/>',
  nagiBaste: '<path d="M12 22 2 9l2-2 8 15L10 3h4l-2 19L20 7l2 2Z"/>',
  nagiBackstitch: '<path d="M4 18a8 8 0 0 1 8-12h9m-5-4 5 4-5 4M4 18l6 2"/>',
  nagiSnare: '<path d="M2 21 9 14M14 9l8-7M4 6q4-6 11 3l5 6q0 9-8 4L4 11q-2-3 0-5ZM5 15 15 5M10 20l10-10"/>',
  nagiSeam: '<path d="M2 12Q7 5 12 8q5-3 10 4-10 12-20 0Zm0 0h20M7 10l3 5m0-5-3 5m7-5 3 5m0-5-3 5"/>',
  nagiSpool: '<path d="M5 23 14 5Q21-3 20 7ZM15 10l3-5M1 14q3-6 12-3t10-5"/>',
  nagiCut: '<path d="M4 4 20 20V4L4 20ZM2 4h4M18 4h4M2 20h4M18 20h4"/>',
  ferroDisc: '<ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-32 12 12)"/><circle cx="12" cy="12" r="2"/>',
  polarity: '<ellipse cx="12" cy="7" rx="9" ry="4"/><path d="M3 12Q12 20 21 12M3 17Q12 25 21 17"/>',
  disassemble: '<path d="m11 3 9 9-9 9-5-9zM2 5h5M2 17h4"/>',
  plating: '<path d="M2 5 12 9 22 5 12 21ZM3 11l9 5 9-5"/>',
  ferroFlux: '<path d="M3 4v16M21 4v16M3 12Q7 4 12 12T21 12"/>',
  lodestone: '<circle cx="12" cy="12" r="6"/><path d="M8 2 2 12l6 10M16 2l6 10-6 10"/>',
  singularity: '<path d="M2 2 22 22M2 22 22 2M12 2v20M2 12h20"/><circle cx="12" cy="12" r="5"/>',
  remanence: '<path d="M1 6h10M1 12h6M1 18h10M10 12l6-8 6 8-6 8z"/>',
  bolt: '<path d="M4 20 15 9"/><path d="M10 5h9v9"/>',
  orb: '<circle cx="14" cy="10" r="6"/><path d="M4 20l5-5M3 15l3-2M9 21l2-3"/>',
  blink: '<path d="M5 6l6 6-6 6M13 6l6 6-6 6"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z"/>',
  meteor: '<circle cx="15" cy="15" r="5"/><path d="M3 3l8.5 8.5M8 3l6 6M3 8l6 6"/>',
  cleave: '<path d="M3 15c3-7 15-7 18 0"/><path d="M16 8.5l5 6.5-7 .5"/>',
  hook: '<path d="M3 21l9-9"/><path d="M12 12V7a4 4 0 1 1 8 0v2l-3-2"/>',
  leap: '<path d="M3 18c2-9 16-9 18 0"/><path d="M15 16l6 2 1-6"/><path d="M7 21h10"/>',
  // A thrown axe: the haft tipped over, the blade at its head, and the arc it tumbles along.
  axethrow: '<path d="M8 20l8-8"/><path d="M13 9c2-3 6-3 8-1-1 2-4 4-6 3z"/><path d="M3 12c1-5 5-8 9-8"/>',
  counter: '<circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8"/>',
  whirl: '<path d="M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-6 6 6 0 1 1-6 6"/>',
  wisp: '<path d="M12 21c-4 0-6-3-6-6 0-4 4-5 4-10 3 2 4 4 4 7 1-1 2-2 2-4 2 2 2 4 2 7 0 3-2 6-6 6z"/><circle cx="12" cy="16" r="1.6"/>',
  // Grakk's Standard: a banner on its pole.
  standard: '<path d="M6 21V3"/><path d="M6 4h12l-3 4 3 4H6"/>',
  // Borza, until her icons are drawn: a crossbow bolt, the windlass's crank and its shot, a net, a leap off caltrops,
  // a cloak, a jaw trap, three runners meeting.
  crossbolt: '<path d="M4 20 18 6"/><path d="M14 5h5v5"/><path d="M4 16l4 4M6 14l4 4"/>',
  windlass: '<circle cx="8" cy="16" r="4"/><path d="M8 16l3-3"/><path d="M11 13 20 4"/><path d="M16 4h4v4"/>',
  netbolt: '<path d="M4 12l8-8 8 8-8 8z"/><path d="M8 8l8 8M16 8l-8 8"/>',
  bound: '<path d="M5 18c2-8 12-10 15-4"/><path d="M17 11l3 3 2-4"/><path d="M3 21l1-2 1 2 1-2 1 2"/>',
  chase: '<path d="M4 18c3-1 5-4 6-8M10 10l4-5 3 3-4 4"/><path d="M3 9h4M2 13h4M5 5h4"/>',
  snare: '<path d="M3 14c3 4 15 4 18 0"/><path d="M3 14l3-5 3 4 3-5 3 5 3-4 3 5"/>',
  pack: '<path d="M3 4l7 7M21 4l-7 7M12 3v8"/><circle cx="12" cy="16" r="4"/>',
  // Krom
  maul: '<path d="M4 20 14 10"/><path d="M11 7l6-4 4 4-4 6z"/>',
  wall: '<path d="M3 8h18v10H3z"/><path d="M3 13h18M9 8v5M15 8v5M12 13v5"/>',
  ram: '<path d="M3 12h13"/><path d="M11 6l6 6-6 6"/><path d="M21 5v14"/>',
  stoneskin: '<path d="M12 3l7 4v6c0 4-3 6.5-7 8-4-1.5-7-4-7-8V7z"/><path d="M10 8l3 3-2 3 2 3"/>',
  boulder: '<circle cx="12" cy="13" r="7"/><path d="M8 10l3 2-1 3M14 9l2 3"/>',
  colosseum: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="4 2.6"/><circle cx="12" cy="12" r="2"/>',
  // Lune
  shard: '<path d="M4 20 13 11"/><path d="M11 4c5 1 8 4 9 9-4-1-7-4-9-9z"/>',
  well: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
  float: '<circle cx="12" cy="9" r="5"/><path d="M6 19c2-1 4-1 6 0s4 1 6 0"/>',
  ebb: '<path d="M14 4a8 8 0 1 0 0 16a6 6 0 1 1 0-16z"/><path d="M15 12h7M19 9l3 3-3 3"/>',
  moon: '<path d="M16 3a9 9 0 1 0 5 13 7 7 0 0 1-5-13z"/>',
  maelstrom: '<path d="M12 12a1.5 1.5 0 1 1 1.5 1.5 3.5 3.5 0 1 1-3.5-5 5.5 5.5 0 1 1-5.5 5.5 7.5 7.5 0 0 1 7.5-7.5"/>',
  // Gochu
  claw: '<path d="M5 17c1-7 6-12 13-12-2 4-2 7 1 10-5 2-9 3-14 2z"/><path d="M18 5c-4 2-6 5-6 8"/>',
  scuttle: '<path d="M4 15c3-5 13-5 16 0"/><path d="M14 9l6 6-6 3"/><path d="M3 19c4-2 8-2 12 0"/>',
  pot: '<path d="M5 11h14l-1.5 8h-11z"/><path d="M4 8l14-4"/><path d="M12 4V2M9 5L8 3"/>',
  steam: '<path d="M6 20c-2-3 2-4 0-7s2-4 0-7"/><path d="M12 20c-2-3 2-4 0-7s2-4 0-7"/><path d="M18 20c-2-3 2-4 0-7s2-4 0-7"/>',
  tteok: '<path d="M4 20 19 5"/><rect x="10" y="6" width="8" height="4" rx="2" transform="rotate(-45 14 8)"/>',
  kimchi: '<path d="M8 5h8v3l2 4v6c0 2-2 3-6 3s-6-1-6-3v-6l2-4z"/><path d="M6 8h12"/>',
  ramen: '<path d="M4 12h16c0 5-3 8-8 8s-8-3-8-8z"/><path d="M7 12c0-3 2-5 5-5s5 2 5 5"/><path d="M16 4l-4 6M19 5l-5 5"/>',
  // Hystrix
  spray: '<path d="M4 20 12 3M4 20 17 5M4 20 20 9M4 20 21 14"/><path d="M4 20 7 5"/>',
  needle: '<path d="M4 20 18 6"/><path d="M15 5l4-1-1 4"/><path d="M7 13l-3-1M11 9l-2-3"/>',
  tumble: '<circle cx="14" cy="12" r="6"/><path d="M14 6V3M19 8l2-2M20 12h3M19 16l2 2M14 18v3M9 16l-2 2"/><path d="M2 9h5M1 13h5M3 17h3"/>',
  bristle: '<circle cx="12" cy="13" r="4"/><path d="M12 9V3M8 10 4 6M16 10l4-4M7 13H2M17 13h5M8 16l-3 4M16 16l3 4"/>',
  caltrops: '<path d="M3 20h18"/><path d="M6 20 8 9M12 20V6M18 20 16 9"/><path d="M9 20l1-6M15 20l-1-6"/>',
  hoglet: '<path d="M4 16c0-5 4-9 9-9 4 0 7 3 7 7l2 2h-5c-1 2-3 3-6 3-4 0-7-1-7-3z"/><path d="M8 8 7 4M12 7V3M16 8l2-4"/><circle cx="18" cy="13" r=".8"/>',
  quillburst: '<circle cx="12" cy="12" r="4"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M4.9 4.9l3.5 3.5M15.6 15.6l3.5 3.5M4.9 19.1l3.5-3.5M15.6 8.4l3.5-3.5"/>',
  impaler: '<path d="M2 12h17"/><path d="M15 8l7 4-7 4z"/><path d="M5 9v6M8 10v4"/>',
  // Tala
  // A cartridge standing on its rim.
  bullet: '<path d="M9 21V10c0-4 1.5-6.5 3-7.5 1.5 1 3 3.5 3 7.5v11z"/><path d="M9 17h6M8 21h8"/>',
  // A long barrel with a sight ring at its muzzle.
  longshot: '<path d="M3 20 15 8"/><circle cx="17.5" cy="6.5" r="3.5"/><path d="M17.5 1.5v3M17.5 8.5v3M12.5 6.5h3M19.5 6.5h3"/>',
  // The blast one way, the body thrown the other.
  kickback: '<path d="M13 12l8-5v10z"/><path d="M11 12H3"/><path d="M6 8l-4 4 4 4"/>',
  // A butterfly winding key, and the turn it is given.
  overwind: '<circle cx="7.5" cy="7.5" r="3.5"/><circle cx="16.5" cy="7.5" r="3.5"/><path d="M12 9v9"/><path d="M6 19c2 2.5 10 2.5 12 0"/><path d="M16 17.5l2 1.5-.5 2.5"/>',
  // A round mine on four little legs, its key on top.
  ticker: '<circle cx="12" cy="13" r="5"/><path d="M12 8V5M10 4h4M8 17l-2 3M16 17l2 3M7 12H4M17 12h3"/><path d="M12 11v2l1.5 1"/>',
  // The drum from its end: six chambers round the pin.
  drumfire: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="6.5" r="1.6"/><circle cx="16.8" cy="9.2" r="1.6"/><circle cx="16.8" cy="14.8" r="1.6"/><circle cx="12" cy="17.5" r="1.6"/><circle cx="7.2" cy="14.8" r="1.6"/><circle cx="7.2" cy="9.2" r="1.6"/><circle cx="12" cy="12" r="1"/>',
  // Phalena
  // A puff of dust flying on: a drifting trail and the bolt at its head.
  mothdust: '<circle cx="17" cy="7" r="3"/><path d="M3 21c3-1 5-4 8-5M6 15c2-1 4-3 6-4"/><circle cx="5" cy="19" r=".8"/><circle cx="9" cy="13" r=".8"/>',
  // A circle filling, and the z of a sleeper over it.
  lullaby: '<circle cx="12" cy="14" r="7" stroke-dasharray="3 2.4"/><path d="M9 11h6l-6 6h6"/><path d="M16 3h4l-4 4h4"/>',
  // Gone in a puff: chevrons away, a cloud left behind.
  flit: '<path d="M13 6l6 6-6 6"/><path d="M3 15c0-2 1.5-3 3-3 .5-1.5 2-2 3-1.5 1.5 0 2.5 1.5 2 3H3z"/>',
  // A wing beating forward.
  wingbeat: '<path d="M4 20C4 11 9 5 18 4c-1 3-3 5-6 6 3 0 5 1 7 3-3 1-6 1-8 0 1 2 1 4 0 6-2-2-4-2-7 1z"/>',
  // A round lantern on its ring.
  lanternMoth: '<circle cx="12" cy="4" r="1.6"/><path d="M8 7h8l1 3H7z"/><path d="M7 10c0 7 1.5 9 5 9s5-2 5-9"/><path d="M10 10v8M14 10v8"/>',
  // A lantern held high, its light all round.
  vigil: '<path d="M9 9h6l1 2H8z"/><path d="M8 11c0 5 1 7 4 7s4-2 4-7"/><path d="M12 3v3M4 12H2M22 12h-2M5.5 5.5l1.5 1.5M18.5 5.5 17 7"/>',
  // Kinds without a champion right now (tests and whoever takes them next).
  // E skills that have no painted icon yet (ADR 0021).
  // A net flung open: its rim and the mesh across it, two weights at the corners.
  net: '<path d="M4 6c5-3 11-3 16 0-1 6-4 11-8 14-4-3-7-8-8-14z"/><path d="M8 5l4 15M16 5l-4 15M5 10h14M7 15h10"/>',
  // Two eye-spots on spread wings.
  eyespots: '<path d="M12 12C8 4 3 5 2 9s3 9 10 3zM12 12c4-8 9-7 10-3s-3 9-10 3z"/><circle cx="6.5" cy="9" r="1.6"/><circle cx="17.5" cy="9" r="1.6"/>',
  // Quills falling on a circle.
  quillrain: '<ellipse cx="12" cy="19" rx="8" ry="2.5"/><path d="M7 3v10M12 2v12M17 3v10"/><path d="M5.5 11 7 13l1.5-2M10.5 12l1.5 2 1.5-2M15.5 11l1.5 2 1.5-2"/>',
  owl: '<circle cx="12" cy="13" r="7"/><circle cx="9.5" cy="11.5" r="2"/><circle cx="14.5" cy="11.5" r="2"/><path d="M12 14v2M8 6l1 2M16 6l-1 2"/>',
  paw: '<circle cx="6.5" cy="10" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="14" cy="6" r="2"/><circle cx="17.5" cy="10" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5-2 3-4 3-4 0-4-3z"/>',
  // Jana (line icons until they are drawn)
  // A feather flying point first.
  quickFeather: '<path d="M4 20 20 4"/><path d="M20 4c-6 0-10 3-11 9l3 3c6-1 9-5 8-12z"/><path d="M9 13l3 3"/>',
  // Two feathers closing on one point from either side.
  pincer: '<path d="M3 5l7 7-7 7"/><path d="M21 5l-7 7 7 7"/><circle cx="12" cy="12" r="1.6"/>',
  // Two places, and the arrows that trade them.
  switch: '<circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="12" r="2.5"/><path d="M7 7c3-3 7-3 10 0M15 4l2 3-3 1"/><path d="M17 17c-3 3-7 3-10 0M9 20l-2-3 3-1"/>',
  // A figure, and the outline of the one it was taken for.
  fakeOut: '<circle cx="8" cy="7" r="3"/><path d="M3 20c0-5 2-8 5-8s5 3 5 8"/><circle cx="16" cy="7" r="3" stroke-dasharray="2 2"/><path d="M13 12c1-.5 2-.5 3-.5 3 0 5 3 5 8" stroke-dasharray="2 2"/>',
  // Something bright on a string, and the pull toward it.
  lure: '<path d="M12 2v7"/><path d="M12 9l4 5-4 5-4-5z"/><path d="M3 12h3M18 12h3M5 19l2-2M19 19l-2-2"/>',
  // Two of him, side by side.
  double: '<circle cx="8" cy="7" r="3"/><path d="M3 20c0-5 2-8 5-8s5 3 5 8"/><circle cx="16" cy="7" r="3"/><path d="M13 13c1-.7 2-1 3-1 3 0 5 3 5 8"/>',
  // Five places on a ring.
  mirrors: '<circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/><circle cx="12" cy="4" r="2"/><circle cx="19.6" cy="9.5" r="2"/><circle cx="16.7" cy="18.5" r="2"/><circle cx="7.3" cy="18.5" r="2"/><circle cx="4.4" cy="9.5" r="2"/>',
  // Chanchu (line icons until he has painted ones)
  // A ball of spit on its way.
  spitball: '<circle cx="16" cy="8" r="4"/><path d="M4 20l6-6M5 14l3-2M10 21l2-3"/>',
  // A tongue out of the corner, its sticky tip.
  tongue: '<path d="M3 12v9"/><path d="M3 18c5 0 7-3 9-6s4-6 8-6"/><circle cx="19" cy="6.5" r="2.5"/>',
  // A round body coming down on the end of its arc.
  bellyflop: '<path d="M3 10c3-6 11-6 14 1"/><ellipse cx="14" cy="15" rx="6.5" ry="4"/><path d="M3 21h18"/>',
  // A mouth wide open, an eye over it.
  openwide: '<path d="M20 6.5 11 12l9 5.5a10 10 0 1 1 0-11z"/><circle cx="9" cy="7.5" r="1"/>',
  // A puddle, bubbles rising off it.
  bog: '<ellipse cx="12" cy="17" rx="9" ry="4"/><circle cx="8" cy="9" r="1.5"/><circle cx="15" cy="6" r="2"/><path d="M9 17c1-1 4-1 5 0"/>',
  // A tadpole in its bubble.
  tadpole: '<circle cx="12" cy="12" r="9"/><circle cx="10" cy="11" r="3"/><path d="M13 12c2 0 3 2.5 5 1.5"/>',
  // A great mouth, and two heads looking out of it.
  biggulp: '<path d="M3 9c0 7 4 11 9 11s9-4 9-11z"/><path d="M3 9c3-3 15-3 18 0"/><circle cx="9" cy="13" r="1.6"/><circle cx="15" cy="13" r="1.6"/>',
  // Out of the mouth and away.
  spitout: '<path d="M10 4a8 8 0 1 0 0 16"/><path d="M9 12h12M17 8l4 4-4 4"/>',
  // Tenebra
  // A drop of wax, a glint in it.
  drip: '<path d="M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/>',
  // A candle: its flame, and a run of wax down its side.
  hexCandle: '<path d="M12 2c2 2.5 2.5 4.5 0 6.5-2.5-2-2-4 0-6.5z"/><path d="M8 11h8v10H8z"/><path d="M12 8.5V11M8 14c1.5 1.5 2.5 1.5 3 0"/>',
  // Wisps drifting off.
  smoke: '<path d="M4 18c3-2 3-5 6-5s3 3 6 1 3-6 5-8"/><path d="M3 12c2-2 4-2 6-1M13 20c2 0 4-1 6-3"/>',
  // A puddle, and what is left of her sinking into it.
  melt: '<ellipse cx="12" cy="17" rx="9" ry="3.5"/><path d="M8 16c0-4 2-7 4-7s4 3 4 7"/><path d="M12 4v2M7 6l1 1.5M17 6l-1 1.5"/>',
  // A seal of wax pressed with a flame.
  waxSeal: '<path d="M12 3l2 2.2 3-.4.4 3L20 10l-1.6 2.6L20 15l-2.6 1.2-.4 3-3-.4L12 21l-2-2.2-3 .4-.4-3L4 15l1.6-2.4L4 10l2.6-1.2.4-3 3 .4z"/><path d="M12 8.5c1.6 1.8 2 3.2 0 5-2-1.8-1.6-3.2 0-5z"/><path d="M10 15.5h4"/>',
  // A button struck through.
  jinx: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/><path d="M12 7.5v2M12 14.5v2M7.5 12h2M14.5 12h2"/>',
  // Three stubs of candle on the floor, each with its flame.
  votives: '<path d="M3 21h18"/><path d="M4.5 21v-6h4v6M10 21v-8h4v8M15.5 21v-6h4v6"/><path d="M6.5 12.5c1-1.2 1-2.2 0-3.3-1 1.1-1 2.1 0 3.3zM12 10.5c1-1.2 1-2.2 0-3.3-1 1.1-1 2.1 0 3.3zM17.5 12.5c1-1.2 1-2.2 0-3.3-1 1.1-1 2.1 0 3.3z"/>',
  // A doll with a pin in it.
  effigy: '<circle cx="11" cy="6" r="3"/><path d="M11 9v7M5 12h12M11 16l-4 5M11 16l4 5"/><path d="M14 10l6-6"/><circle cx="20.5" cy="3.5" r=".8"/>',
  // Atrax (line icons until his are drawn)
  // Two fangs.
  fang: '<path d="M7 4c0 7 1 12 4 16 1-5 0-11-1-16z"/><path d="M17 4c0 7-1 12-4 16-1-5 0-11 1-16z"/>',
  // A line from his feet to where it stuck on a wall.
  dragline: '<path d="M3 21 16 8"/><path d="M19 3v18"/><circle cx="17" cy="7" r="1.8"/>',
  // A leap, and a second, shorter one.
  pounce: '<path d="M2 18c2-10 9-10 11 0"/><path d="M13 18c1-6 6-6 8 0"/><path d="M18.500 14.500l2.500 3.500 1.500-4"/>',
  // Over the attacker, to land behind it.
  backflip: '<circle cx="12" cy="18" r="2.5"/><path d="M4 18C4 6 20 6 20 14"/><path d="M17 11.500l3 3 3-3"/>',
  // A fan of silk strands out of one point, each ending in a glob.
  silkspray: '<path d="M3 21 9 4M3 21l9-13M3 21l13-8M3 21l17-3"/><circle cx="9.500" cy="3.500" r="1.500"/><circle cx="12.500" cy="7.500" r="1.500"/><circle cx="16.500" cy="12.500" r="1.500"/><circle cx="20.500" cy="17.500" r="1.500"/>',
  // A tall stake: a flat top with hooks, a banded shaft, a cone driven into the floor.
  stake: '<path d="M7 4h10M8 4l-1 2.500M16 4l1 2.500M12 4v13M10 9h4M10 13h4M9.500 17h5l1 4h-7z"/>',
  // Two fangs bared.
  frenzy: '<path d="M4 4c3 2 4 6 3 11l-2 5"/><path d="M20 4c-3 2-4 6-3 11l2 5"/><path d="M9 4h6"/><circle cx="10" cy="8" r="1"/><circle cx="14" cy="8" r="1"/>',
  // Senba (a first draft: line icons only)
  // A paper dart, nose up and to the right, its fold down the middle.
  paperDart: '<path d="M21 3 3 10l7 3 3 8z"/><path d="M21 3 10 13"/>',
  // A sheet with one crease across it, and the wave it sends.
  crease: '<path d="M3 7h18v10H3z"/><path d="M3 17 21 7"/><path d="M15 20l3 1M19 18l2 1"/>',
  // Gone here, out there: a step folded away between two marks.
  slip: '<path d="M4 18h5l3-12h5"/><path d="M15 3l3 3-3 3"/><circle cx="5" cy="18" r="1.4"/>',
  // A pleat: a sheet folded to and fro, seen from its edge, a shot going into it.
  pleat: '<path d="M10 4l5 3-5 3 5 3-5 3 5 3"/><path d="M2 12h6M6 10l2 2-2 2"/>',
  // A frog folded of paper: two eyes on a flat head, its hind legs tucked.
  paperFrog: '<path d="M4 16c0-5 3-8 8-8s8 3 8 8z"/><circle cx="8.5" cy="7.5" r="2"/><circle cx="15.5" cy="7.5" r="2"/><path d="M4 16l-2 4h5M20 16l2 4h-5M9 13h6"/>',
  // A paper crane: wings up, neck and beak forward, tail back.
  crane: '<path d="M3 15l6-3 3-8 3 8 6 3-9 3z"/><path d="M12 4v14"/><path d="M21 15l2-4M3 15 1 12"/>',
  // A sheet folded over along a dashed crease, and the arrow of the fold.
  foldOver: '<path d="M4 20V6h8"/><path d="M12 6v14" stroke-dasharray="2.4 2"/><path d="M12 6l8 4v10h-8"/><path d="M17 3c-3-1-6 0-8 2M9 5l1-3M9 5l3 1"/>',
  // Trill (line icons until his are drawn)
  // An eighth note.
  note: '<circle cx="8" cy="17" r="3"/><path d="M11 17V5l8-2v4l-8 2"/>',
  // Once more: an arrow coming round, and a tick inside it.
  encore: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M18 2v5h-5"/><path d="M8.5 12l2.5 3 4.5-5.5"/>',
  // A hop on two small wings.
  flutter: '<path d="M3 20c2-7 16-7 18 0"/><path d="M12 10C10 6 6 5 4 7c1 3 4 4 8 3zM12 10c2-4 6-5 8-3-1 3-4 4-8 3z"/>',
  // Faster: two chevrons running into a bar line.
  allegro: '<path d="M4 6l6 6-6 6M11 6l6 6-6 6"/><path d="M20 5v14"/>',
  // The hold sign: an arc over a dot, on the line.
  fermata: '<path d="M4 15a8 8 0 0 1 16 0"/><circle cx="12" cy="14" r="1.6"/><path d="M3 20h18"/>',
  // A tuning fork on its stem.
  tuningFork: '<path d="M9 3v8a3 3 0 0 0 6 0V3"/><path d="M12 14v7"/><path d="M9 21h6"/>',
  // Back to the start: an arrow turning back round a clock's hands.
  daCapo: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M6 2v5h5"/><path d="M12 8v4l-3 2"/>',
  // Rosmar
  // A pole with an iron hook at its end.
  gaff: '<path d="M4 20 15 9"/><path d="M15 9c2-4 7-2 6 2-.5 2-2 3-4 3"/>',
  // A barbed head on its shaft, the line trailing from its butt.
  harpoon: '<path d="M5 19 18 6"/><path d="M12 6h6v6"/><path d="M14 10l-4-1M14 10l1 4"/><path d="M5 19c-2-1-2-4 0-4s2 3 4 2"/>',
  // A round belly sliding on the floor, lines of speed behind it.
  bellyslide: '<path d="M7 16c0-5 3-8 8-8 4 0 6 3 6 5.5 0 1.5-1 2.5-3 2.5z"/><path d="M2 20h17M1 12h4M2 16h3"/>',
  // A round body, banded: a hide too thick to cut.
  blubber: '<circle cx="12" cy="13" r="8"/><path d="M6 10c3.5 2 8.5 2 12 0M7 16c3 1.8 7 1.8 10 0"/>',
  // A coil of line.
  tangle: '<path d="M4 12c0-4 4-6 8-6s8 2 8 6-4 6-8 6-6-2-6-5 3-4 6-4 4 1.5 4 3-2 3-4 3"/>',
  // An anchor: ring, stock, shank and arms.
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v13"/><path d="M8 11h8"/><path d="M4 14c0 4 4 6 8 6s8-2 8-6"/><path d="M4 14l-1 3M20 14l1 3"/>',
  // A body held up on two arms, and the way it is about to go.
  heave: '<path d="M4 7h13"/><path d="M8 13 6 7M16 13l2-6"/><circle cx="12" cy="13.5" r="2.5"/><path d="M12 16v6"/><path d="M19 4l3 3-3 3"/>',
  // Varga (line icons of a first draft): a sickle with a drop, a drop thrown and drawn back, a body in a body, a linked
  // ring of drops, a gash, a bat, a wave drawn back.
  sickle: '<path d="M5 21l4-5"/><path d="M9 16C4 9 9 3 17 3c-5 2-7 7-3 11 2 2 5 2 7 1-3 4-8 4-12 1z"/><path d="M19 17c1.500 2 2 2.800 2 3.500a1.800 1.800 0 0 1-3.600 0c0-.7.6-1.500 1.600-3.500z"/>',
  siphon: '<path d="M12 7c2.500 3.300 3.800 5 3.800 7a3.800 3.800 0 0 1-7.600 0c0-2 1.300-3.700 3.800-7z"/><path d="M4 8c2-4 6-5.500 10-4.500M14 3.500L11.500 1.500M14 3.500l-2 2.500"/><path d="M20 16c-2 4-6 5.500-10 4.500M10 20.500l2.500 2M10 20.500l2-2.500"/>',
  possession: '<circle cx="12" cy="5" r="3"/><path d="M5 21c0-7 3-11 7-11s7 4 7 11"/><circle cx="12" cy="14" r="1.500"/><path d="M9 21c0-3 1-5 3-5s3 2 3 5"/>',
  bloodPact: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M15 9l-5 0 2-2M9 14l5 0-2 2"/>',
  openWound: '<path d="M4 20C8 12 14 7 21 4 17 11 12 16 4 20z"/><path d="M8 7v3M5 10v3M17 15v3M20 12v3"/>',
  bat: '<path d="M12 9l-1.500-3-1 2C6 6 3 7 1 10c3 0 4 1 4.500 3.500 2-1 3.500 0 4 2L12 19l2.500-3.500c.5-2 2-3 4-2C19 11 20 10 23 10c-2-3-5-4-8.500-2l-1-2z"/>',
  redTide: '<path d="M3 12a9 9 0 0 1 18 0"/><path d="M3 12a9 9 0 0 0 9 9"/><path d="M12 7v6M9 10.500l3 3 3-3"/><path d="M15 20c2-1 4-3 5-5"/>',
};

export const CHAMPION_EMBLEMS: Record<string, string> = {
  // A drop of blood with two wings folded round it (a first draft).
  varga: '<path d="M24 8c6 9 10 14 10 20a10 10 0 0 1-20 0c0-6 4-11 10-20z"/><path d="M14 30C6 28 4 20 6 10c4 2 7 5 9 9M34 30c8-2 10-10 8-20-4 2-7 5-9 9"/><path d="M19 28a5 5 0 0 0 5 5"/><path d="M18 42h12"/>',
  // An oval mask with two slits under a sunburst of stakes (a first draft).
  efua: '<ellipse cx="24" cy="29" rx="10" ry="14"/><path d="M18 27h4M26 27h4"/><path d="M24 11V3M16 13l-4-7M32 13l4-7M10 19l-7-4M38 19l7-4"/>',
  nagi: '<path d="M24 4C9 4 4 16 8 26q4 10 16 18 12-8 16-18C44 16 39 4 24 4ZM12 16l9 9q-8 0-9-9Zm24 0-9 9q8 0 9-9ZM16 30l4 4m0-4-4 4m6-4 4 4m0-4-4 4m6-4 4 4m0-4-4 4"/>',
  ferro: '<path d="M24 4 41 19 24 44 7 19ZM8 18l16 10 16-10"/><circle cx="24" cy="16" r="5"/>',
  // A candle burning on the crown of a wide hat.
  wick:
    '<path d="M24 3c3 4 4 7 0 10-4-3-3-6 0-10z"/><path d="M20 13h8l3 15H17z"/><path d="M4 31c7-5 33-5 40 0-7 4-33 4-40 0z"/><path d="M15 34c0 6 4 10 9 10s9-4 9-10"/><path d="M20 20c1 2 2 2 3 0"/>',
  // A moth spread wide, its wings' eye-spots, the antennae up.
  hush:
    '<path d="M24 14v26"/><path d="M24 18C16 6 4 8 6 20c1 6 8 8 18 4M24 18C32 6 44 8 42 20c-1 6-8 8-18 4"/><path d="M24 26c-6 2-12 6-10 12 3 3 8-2 10-8M24 26c6 2 12 6 10 12-3 3-8-2-10-8"/><circle cx="14" cy="16" r="2.5"/><circle cx="34" cy="16" r="2.5"/><path d="M22 13c-2-4-5-6-8-6M26 13c2-4 5-6 8-6"/>',
  // A sheriff's star over the six chambers of a drum.
  tally:
    '<circle cx="24" cy="24" r="17"/><path d="M24 11l3.5 8.5 9 .5-7 5.8 2.3 8.9L24 29.8l-7.8 4.9 2.3-8.9-7-5.8 9-.5z"/>',
  quill:
    '<path d="M24 40c-8 0-13-5-13-11s5-11 13-11 13 5 13 11-5 11-13 11z"/><path d="M24 18 24 5M18 19l-5-11M30 19l5-11M14 23 6 15M34 23l8-8M12 29H4M36 29h8"/>',
  pyra:
    '<path d="M24 42c-8 0-13-5-13-12 0-8 7-11 8-19 4 3 6 7 6 11 2-2 3-5 3-8 5 4 9 9 9 16 0 7-5 12-13 12z"/><path d="M24 42c-3 0-5-2-5-5 0-4 4-5 5-9 2 2 5 5 5 9 0 3-2 5-5 5z"/>',
  cairn: '<path d="M13 41h22M16 41l2-18h12l2 18"/><path d="M14 23V9h5v5h3V9h4v5h3V9h5v14z"/>',
  lune: '<path d="M30 6a18 18 0 1 0 12 26 14 14 0 0 1-12-26z"/><circle cx="34" cy="14" r="2.2"/>',
  grakk: '<path d="M14 40 34 14"/><path d="M30 8c6 1 10 5 11 11l-7 2-6-6z"/><path d="M10 22c0-6 4-10 10-11v12c0 5-3 9-10 11z"/>',
  gochu:
    '<path d="M14 32c-5-6-5-16 2-22 1 6 4 10 8 12 4-2 7-6 8-12 7 6 7 16 2 22"/><path d="M12 34c3 5 7 7 12 7s9-2 12-7c-4-3-8-4-12-4s-8 1-12 4z"/>',
  // A magpie's head, and the same head again behind it.
  feint:
    '<path d="M10 30c0-9 5-15 12-15 5 0 9 3 10 8l8 3-8 2c-1 6-5 10-11 10-7 0-11-3-11-8z"/><circle cx="25" cy="23" r="1.8"/><path d="M8 22c1-6 4-10 9-12" stroke-dasharray="3 3"/><path d="M14 10c3-2 7-3 11-2 4 1 6 3 8 6" stroke-dasharray="3 3"/>',
  // A toad's face: two eyes on top, a mouth from side to side.
  gulp: '<path d="M8 28c0-9 7-14 16-14s16 5 16 14-7 12-16 12S8 37 8 28z"/><circle cx="15" cy="13" r="5"/><circle cx="33" cy="13" r="5"/><path d="M12 29c6 5 18 5 24 0"/>',
  // A jumping spider from above: the abdomen, the head with its two great eyes, eight legs.
  latch:
    '<circle cx="24" cy="29" r="7"/><circle cx="24" cy="17" r="5"/><circle cx="22" cy="15" r="1.200"/><circle cx="26" cy="15" r="1.200"/><path d="M19 17 9 11l-3 5M19 20 7 20l-3 6M19 26 9 31l-2 7M21 34l-6 6M29 17l10-6 3 5M29 20l12 0 3 6M29 26l10 5 2 7M27 34l6 6"/>',
  // A paper crane over the crease it was folded on (a first draft).
  fold:
    '<path d="M6 30l12-6 6-16 6 16 12 6-18 6z"/><path d="M24 8v28"/><path d="M42 30l4-8M6 30 2 24"/><path d="M8 42h32" stroke-dasharray="5 4"/>',
  // Two beamed notes with a cricket's antennae.
  solara: '<circle cx="24" cy="24" r="10"/><path d="M24 3v8m0 26v8M3 24h8m26 0h8M9 9l6 6m18 18 6 6M9 39l6-6m18-18 6-6"/>',
  trill:
    '<circle cx="16" cy="35" r="5"/><circle cx="33" cy="31" r="5"/><path d="M21 35V15l17-4v20"/><path d="M21 21l17-4"/><path d="M21 15C18 8 12 6 7 8M38 11c1-4 4-6 8-5"/>',
  // A walrus from the front: the round head, the whiskered muzzle and the two tusks.
  haul:
    '<path d="M9 21c0-8 6-13 15-13s15 5 15 13c0 5-3 9-8 10H17c-5-1-8-5-8-10z"/><circle cx="18" cy="18" r="1.6"/><circle cx="30" cy="18" r="1.6"/><path d="M16 25c2 3 6 3 8 0 2 3 6 3 8 0"/><path d="M19 31l-1 11M29 31l1 11"/>',
};

/** Key shown for each ability slot. The bindings themselves are `KEY_SLOTS` in game/Game.ts: change both together. */
/** The EX modifier, as it is printed in front of a slot's key. */
export const EX_KEY_LABEL = "Shift";
/** The key that opens up the card over a slot (Hud.ts): the rules its description has no room for. */
export const DETAILS_KEY_LABEL = "Alt";

export const KEY_LABELS: Record<string, string> = {
  primary: "LMB",
  secondary: "RMB",
  mobility: "Space",
  q: "Q",
  e: "E",
  companion: "R",
  ultimate: "X",
};
