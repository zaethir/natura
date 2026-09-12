import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve('src/data/world/maps')
const W = 16
const H = 12

const SOLID_GROUND = new Set([
  'tile:water',
  'tile:water_shallow',
  'tile:water_deep',
  'tile:water_dark',
  'tile:city_wall',
  'tile:building',
  'tile:plaster',
  'tile:roof',
  'tile:bookshelf',
  'tile:counter',
  'tile:mountain',
  'tile:cave_wall',
  'tile:crystal',
  'tile:chasm',
  'tile:ice',
  'tile:lava',
])

const WALKABLE_OBJECTS = new Set([
  'prop:shell',
  'prop:starfish',
  'prop:seaweed',
  'prop:flower',
  'prop:bush',
  'prop:herb',
  'prop:rope',
  'prop:gold_bar',
  'prop:copper_bar',
  'prop:coin_pile',
  'prop:treasure',
  'prop:lantern',
  'prop:banner',
  'prop:flag',
  'prop:mug',
  'prop:bottle',
  'prop:books',
  'prop:pillow',
  'prop:quill',
  'prop:seagull',
  'prop:sparkle',
  'prop:net',
  'prop:torch',
  'prop:web',
  'prop:bone',
  'location:stairs_up',
  'location:stairs_down',
  'location:door',
  'location:dock',
  'location:portal',
])

function paint(legend, rows) {
  if (rows.length !== H) throw new Error(`Need ${H} rows, got ${rows.length}`)
  return rows.map((row, y) => {
    if (row.length !== W) throw new Error(`Row ${y} length ${row.length}`)
    return [...row].map((ch) => {
      const tile = legend[ch]
      if (!tile) throw new Error(`Unknown legend '${ch}' on row ${y}`)
      return tile
    })
  })
}

function collisionOf(ground, objects) {
  const grid = ground.map((row) => row.map((id) => SOLID_GROUND.has(id)))
  for (const object of objects) {
    if (WALKABLE_OBJECTS.has(object.assetId)) continue
    if (object.y >= 0 && object.y < H && object.x >= 0 && object.x < W) {
      grid[object.y][object.x] = true
    }
  }
  return grid
}

function obj(id, assetId, x, y, layer = 1) {
  return { id, assetId, x, y, layer }
}

function arrival(id, name, x, y) {
  return { id, type: 'arrival', x, y, trigger: 'enter', name }
}

function warp(id, x, y, label, mapId, arrivalName, facing) {
  return { id, type: 'warp', x, y, trigger: 'interact', label, mapId, arrival: arrivalName, facing }
}

function sign(id, x, y, label, title, text) {
  return { id, type: 'sign', x, y, trigger: 'interact', label, title, text }
}

function examine(id, x, y, label, text) {
  return { id, type: 'examine', x, y, trigger: 'interact', label, text }
}

function blocked(id, x, y, label, text) {
  return { id, type: 'blocked_message', x, y, trigger: 'bump', label, text }
}

function shop(id, x, y, label, shopId, text) {
  return { id, type: 'shop', x, y, trigger: 'interact', label, shopId, text }
}

function choice(id, x, y, label, title, text, choices) {
  return { id, type: 'choice', x, y, trigger: 'interact', label, title, text, choices }
}

function loot(id, x, y, label, entries, emptyText) {
  return {
    id,
    type: 'loot',
    x,
    y,
    trigger: 'interact',
    label,
    once: true,
    emptyText,
    entries,
  }
}

function gather(id, x, y, label, skill, difficulty, entries, extra = {}) {
  return {
    id,
    type: 'gather',
    x,
    y,
    trigger: 'interact',
    label,
    skill,
    difficulty,
    cooldownMs: 30000,
    entries,
    ...extra,
  }
}

function writeMap(map) {
  const file = path.join(ROOT, `${map.id}.json`)
  fs.writeFileSync(file, `${JSON.stringify(map, null, 2)}\n`)
}

function mapOf({ id, name, spawn, edges, ground, objects, events, encounterTableId }) {
  return {
    id,
    name,
    width: W,
    height: H,
    tileSize: 32,
    spawn,
    ...(encounterTableId ? { encounterTableId } : {}),
    edges,
    ground,
    collision: collisionOf(ground, objects),
    objects,
    events,
  }
}

const closed = { mapId: null, blocked: true }

/* ---------- Docks ---------- */
{
  const legend = {
    R: 'tile:roof',
    H: 'tile:building',
    W: 'tile:city_wall',
    C: 'tile:cobble',
    c: 'tile:cobble_road',
    P: 'tile:path',
    D: 'tile:dock_plank',
    d: 'tile:dock_plank_wet',
    s: 'tile:wet_sand',
    S: 'tile:sand',
    '.': 'tile:water_shallow',
    '~': 'tile:water',
  }
  const ground = paint(legend, [
    'RRRRRRccccRRRRRR',
    'HHHHHHccccHHHHHH',
    'HHHHHHccccCCCCCH',
    'CCCCCCccccCCCCCC',
    'DDDDDDDDDDDDDDDD',
    'DDDDDDDDDDDDDDDD',
    'DDDDDDDDDDDDDDDD',
    'dddddddddddddddd',
    'sSsSsSsSsSsSsSsS',
    'SSSSSSSSSSSSSSSS',
    '................',
    '~~~~~~~~~~~~~~~~',
  ])
  const objects = [
    obj('rd-warehouse-l', 'location:warehouse', 2, 1, 2),
    obj('rd-warehouse-r', 'location:warehouse', 13, 1, 2),
    obj('rd-ship', 'location:ship', 13, 5, 2),
    obj('rd-cabin', 'location:house', 11, 5, 2),
    obj('rd-hatch', 'prop:hatch', 5, 7, 2),
    obj('rd-bollard-a', 'prop:bollard', 3, 4, 1),
    obj('rd-bollard-b', 'prop:bollard', 12, 4, 1),
    obj('rd-barrel-a', 'prop:barrel', 4, 5, 1),
    obj('rd-barrel-b', 'prop:barrel', 6, 5, 1),
    obj('rd-crate-a', 'prop:crate', 2, 5, 1),
    obj('rd-crate-b', 'prop:crate', 10, 7, 1),
    obj('rd-rope-a', 'prop:rope', 3, 6, 1),
    obj('rd-rope-b', 'prop:rope', 9, 4, 1),
    obj('rd-net', 'prop:net', 1, 6, 1),
    obj('rd-cannon', 'prop:cannon', 14, 6, 1),
    obj('rd-wheel', 'prop:wheel', 12, 5, 1),
    obj('rd-flag', 'prop:flag', 14, 4, 1),
    obj('rd-lantern-a', 'prop:lantern', 7, 3, 1),
    obj('rd-lantern-b', 'prop:lantern', 10, 3, 1),
    obj('rd-cart', 'prop:cart', 1, 3, 1),
    obj('rd-sack', 'prop:sack', 0, 3, 1),
    obj('rd-shell-a', 'prop:shell', 2, 8, 1),
    obj('rd-shell-b', 'prop:shell', 6, 9, 1),
    obj('rd-shell-c', 'prop:shell', 11, 8, 1),
    obj('rd-star', 'prop:starfish', 14, 9, 1),
    obj('rd-weed', 'prop:seaweed', 8, 9, 1),
    obj('rd-gull', 'prop:seagull', 15, 7, 1),
    obj('rd-lindon', 'npc:captain', 12, 6, 2),
    obj('rd-dockhand', 'npc:dockhand', 4, 3, 2),
    obj('rd-sailor', 'npc:sailor', 9, 6, 2),
    obj('rd-fisher', 'npc:fisher', 1, 8, 2),
    obj('rd-sign', 'prop:sign', 10, 1, 1),
  ]
  writeMap(
    mapOf({
      id: 'renessa_docks',
      name: 'Renessa Docks',
      spawn: { x: 8, y: 6 },
      edges: {
        north: { mapId: 'renessa_city', blocked: false },
        south: closed,
        east: closed,
        west: closed,
      },
      ground,
      objects,
      events: [
        arrival('ev-rd-from-city', 'from_city', 8, 0),
        arrival('ev-rd-from-cabin', 'from_cabin', 11, 6),
        arrival('ev-rd-spawn', 'gangplank', 8, 6),
        warp('ev-rd-cabin', 11, 5, "Enter Lindon's cabin", 'ship_cabin', 'cabin_door', 'north'),
        blocked('ev-rd-hatch', 5, 7, 'Hold hatch', 'The hold is sealed. The hatch will not lift.'),
        examine('ev-rd-hatch-look', 5, 7, 'Inspect the hatch', 'A cargo hatch set into the boards. It is locked from below.'),
        sign(
          'ev-rd-sign',
          10,
          1,
          'Read the quay board',
          'Renessa Quay',
          'NORTH — the city.\n\nLindon Forrest’s ship is tied at the east pier. Town Hall handles papers. Do not swim.',
        ),
        choice(
          'ev-rd-lindon',
          12,
          6,
          'Speak with Lindon',
          'Lindon Forrest',
          'The elf does not look back at the sea. “The ship is behind you. Walk. Town Hall first — Bartholomew Quaren keeps the ledger. After that, the city can try to swallow you.”',
          [
            { label: 'Ask about Exilus', action: { kind: 'message', text: '“Exilus is the name the old books give this place. Walk it before you decide what the books were worth.”' } },
            { label: 'Ask about the hold', action: { kind: 'message', text: '“Sealed. Not your mystery. Not today.”' } },
            { label: 'Leave him to the wind', action: { kind: 'close' } },
          ],
        ),
        sign(
          'ev-rd-dockhand',
          4,
          3,
          'Talk to the dockhand',
          'Dockhand',
          '“Watch the wet boards. Last week a merchant kissed the quay with his teeth. The city is north if you can keep your feet.”',
        ),
        sign(
          'ev-rd-sailor',
          9,
          6,
          'Talk to the sailor',
          'Sailor',
          '“Forrest paid the harbour tax in silver and a stare. That usually works.”',
        ),
        sign(
          'ev-rd-fisher',
          1,
          8,
          'Talk to the fisher',
          'Fisher',
          '“Shells on the wet sand, if you like pocket junk. The deep water will keep the rest.”',
        ),
        gather(
          'ev-rd-shells',
          6,
          9,
          'Pick through the wrack',
          'forage',
          6,
          [{ itemId: 'seashell', faceMin: 1, faceMax: 18, qty: '1' }, { itemId: 'seashell', faceMin: 19, faceMax: 20, qty: '1d2' }],
          { failText: 'Just wet sand.', successText: 'You pocket {item}.' },
        ),
      ],
    }),
  )
}

/* ---------- City ---------- */
{
  const legend = {
    R: 'tile:roof',
    B: 'tile:building',
    W: 'tile:city_wall',
    C: 'tile:cobble',
    c: 'tile:cobble_plaza',
    r: 'tile:cobble_road',
    n: 'tile:rug_navy',
    k: 'tile:rug_crimson',
    A: 'tile:dirt',
    P: 'tile:path',
  }
  const ground = paint(legend, [
    'RRRRRRrrrrRRRRRR',
    'BBBBBBrrrrBBBBBB',
    'BBBBBBrrrrBBBBBB',
    'CCccnnrrrrnnccCC',
    'CCnnnnrrrrnnnnCC',
    'CCnnnkrrrrknnnCC',
    'AAccccrrrrccccAA',
    'AABBBBrrrrBBBBAA',
    'AABBBBrrrrBBBBAA',
    'AAccccrrrrccccAA',
    'CCCCCCrrrrCCCCCC',
    'CCCCCCrrrrCCCCCC',
  ])
  const objects = [
    obj('rc-hall', 'location:castle', 2, 2, 2),
    obj('rc-bank', 'location:bank', 13, 2, 2),
    obj('rc-inn', 'location:inn', 2, 8, 2),
    obj('rc-smith', 'location:smith', 13, 8, 2),
    obj('rc-well', 'location:well', 8, 5, 2),
    obj('rc-statue', 'prop:statue', 5, 5, 1),
    obj('rc-stall', 'location:market', 10, 6, 2),
    obj('rc-julius-stall', 'location:shop', 4, 6, 2),
    obj('rc-banner-l', 'prop:banner', 1, 1, 1),
    obj('rc-banner-r', 'prop:banner', 14, 1, 1),
    obj('rc-lantern-a', 'prop:lantern', 6, 3, 1),
    obj('rc-lantern-b', 'prop:lantern', 9, 3, 1),
    obj('rc-lantern-c', 'prop:lantern', 6, 9, 1),
    obj('rc-lantern-d', 'prop:lantern', 9, 9, 1),
    obj('rc-barrel', 'prop:barrel', 11, 9, 1),
    obj('rc-crate', 'prop:crate', 3, 9, 1),
    obj('rc-cart', 'prop:cart', 12, 5, 1),
    obj('rc-flower', 'prop:flower', 4, 4, 1),
    obj('rc-guard-l', 'npc:guard', 5, 1, 2),
    obj('rc-guard-r', 'npc:guard', 10, 1, 2),
    obj('rc-idarin', 'npc:mage', 9, 5, 2),
    obj('rc-ducat', 'npc:merchant', 10, 6, 2),
    obj('rc-julius', 'npc:alchemist', 4, 6, 2),
    obj('rc-winnifred', 'npc:woman', 0, 6, 2),
    obj('rc-oldman', 'npc:robed', 15, 10, 2),
    obj('rc-child', 'npc:child', 11, 4, 2),
    obj('rc-dog', 'npc:dog', 12, 4, 2),
    obj('rc-villager', 'npc:villager', 3, 4, 2),
  ]
  writeMap(
    mapOf({
      id: 'renessa_city',
      name: 'Renessa',
      spawn: { x: 8, y: 10 },
      edges: {
        north: { mapId: 'renessa_outskirts', blocked: false },
        south: { mapId: 'renessa_docks', blocked: false },
        east: closed,
        west: closed,
      },
      ground,
      objects,
      events: [
        arrival('ev-rc-from-docks', 'from_docks', 8, 11),
        arrival('ev-rc-from-outskirts', 'from_outskirts', 8, 0),
        arrival('ev-rc-from-hall', 'from_town_hall', 2, 3),
        arrival('ev-rc-from-bank', 'from_bank', 13, 3),
        arrival('ev-rc-from-inn', 'from_inn', 2, 9),
        arrival('ev-rc-from-smith', 'from_smith', 13, 9),
        arrival('ev-rc-from-well', 'from_well', 8, 6),
        warp('ev-rc-hall', 2, 2, 'Enter Town Hall', 'town_hall', 'hall_door', 'north'),
        warp('ev-rc-bank', 13, 2, 'Enter the bank', 'bank_denarius', 'bank_door', 'north'),
        warp('ev-rc-inn', 2, 8, 'Enter the inn', 'the_inn', 'inn_door', 'north'),
        warp('ev-rc-smith', 13, 8, 'Enter the smithy', 'tongs_and_hammer', 'smith_door', 'north'),
        warp('ev-rc-well', 8, 5, 'Climb into the well', 'well_cellar', 'well_stairs', 'south'),
        sign('ev-rc-guard-l', 5, 1, 'Talk to the gate guard', 'Gate Guard', '“Outskirts through the north road. Farm and woods after that — when the gate captain says so.”'),
        sign('ev-rc-guard-r', 10, 1, 'Talk to the other guard', 'Gate Guard', '“Town Hall west of the plaza. Bank east. If you are lost, you are new.”'),
        choice(
          'ev-rc-idarin',
          9,
          5,
          'Speak with Idarin',
          'Idarin',
          'The mage’s staff ticks softly, like a clock that has not decided on an hour. “This fountain is a waypoint, in time. I have not bound it. Walk like other people until I do.”',
          [
            { label: 'Ask about fast travel', action: { kind: 'message', text: '“Later. Stones remember feet. Yours have barely arrived.”' } },
            { label: 'Step back', action: { kind: 'close' } },
          ],
        ),
        shop('ev-rc-ducat', 10, 6, 'Trade with Ducat', 'oncia_rare_goods', 'Ducat Oncia arranges a tray of things that do not want to be affordable.'),
        shop('ev-rc-julius', 4, 6, "Trade with Julius", 'litwick_alchemy', 'Julius Litwick uncorks nothing. That is how you know he is working.'),
        sign(
          'ev-rc-winnifred',
          0,
          6,
          'Talk to Winnifred',
          'Winnifred Axen-Heerlez',
          'She keeps to the alley shade. “If you are heading for the farms, do not tell Seymour you saw me. And do not tell me if you do.”',
        ),
        sign(
          'ev-rc-oldman',
          15,
          10,
          'Talk to the Old Man',
          'Old Man',
          'A hood, a pause, a voice like dry paper. “You walked out of a story you have not finished reading. The docks will not keep you. Neither will I. Not yet.”',
        ),
        sign('ev-rc-villager', 3, 4, 'Talk to a townsfolk', 'Townsfolk', '“Statue’s older than the bank. The well is older than both, and it still takes dares.”'),
        sign('ev-rc-child', 11, 4, 'Talk to the child', 'Child', '“Mum said not to go near the well. So I go near the well.”'),
        examine('ev-rc-statue', 5, 5, 'Look at the statue', 'A weathered founder, missing the fingers that used to point at the sea.'),
      ],
    }),
  )
}

/* ---------- Outskirts ---------- */
{
  const legend = {
    G: 'tile:plains',
    g: 'tile:grass_dark',
    D: 'tile:dirt',
    P: 'tile:path',
    F: 'tile:farmland',
    W: 'tile:city_wall',
    R: 'tile:roof',
    B: 'tile:building',
    C: 'tile:cobble',
    c: 'tile:cobble_road',
    r: 'tile:cobble_plaza',
  }
  const ground = paint(legend, [
    'gggGGGgPPggGGGgg',
    'gGGGgggPPgggFFFg',
    'gggFFFgPPgFFFggg',
    'gGGGgggPPggGGGgg',
    'gggggggPPggggggg',
    'WWWWWWWPPWWWWWWW',
    'RRRBBBcccBBBRRRR',
    'BBBCCCcccCCCBBBB',
    'CCCCCCCCCCCCCCCC',
    'CCCCCCccccCCCCCC',
    'CCCCCCccccCCCCCC',
    'CCCCCCccccCCCCCC',
  ])
  const objects = [
    obj('ro-tree-a', 'prop:tree', 2, 1, 1),
    obj('ro-tree-b', 'prop:pine', 13, 1, 1),
    obj('ro-tree-c', 'prop:tree', 12, 3, 1),
    obj('ro-tree-d', 'prop:pine', 1, 3, 1),
    obj('ro-bush-a', 'prop:bush', 4, 2, 1),
    obj('ro-bush-b', 'prop:bush', 10, 4, 1),
    obj('ro-wheat-a', 'prop:wheat', 3, 2, 1),
    obj('ro-wheat-b', 'prop:wheat', 11, 2, 1),
    obj('ro-fence-l', 'prop:fence', 6, 5, 1),
    obj('ro-fence-r', 'prop:fence', 9, 5, 1),
    obj('ro-sign-n', 'prop:sign', 9, 0, 1),
    obj('ro-sign-g', 'prop:sign', 9, 6, 1),
    obj('ro-house-l', 'location:house', 2, 6, 2),
    obj('ro-house-r', 'location:house', 13, 6, 2),
    obj('ro-barrel', 'prop:barrel', 4, 8, 1),
    obj('ro-crate', 'prop:crate', 11, 8, 1),
    obj('ro-cart', 'prop:cart', 1, 9, 1),
    obj('ro-flower', 'prop:flower', 5, 4, 1),
    obj('ro-guard', 'npc:guard', 6, 6, 2),
    obj('ro-villager', 'npc:villager', 10, 8, 2),
    obj('ro-dog', 'npc:dog', 3, 9, 2),
  ]
  writeMap(
    mapOf({
      id: 'renessa_outskirts',
      name: 'Town Outskirts',
      spawn: { x: 8, y: 10 },
      edges: {
        north: closed,
        south: { mapId: 'renessa_city', blocked: false },
        east: closed,
        west: closed,
      },
      ground,
      objects,
      events: [
        arrival('ev-ro-from-city', 'from_city', 8, 11),
        sign(
          'ev-ro-sign-n',
          9,
          0,
          'Read the road marker',
          'North Road',
          'Heerlez Farm and the Mossy Woods lie beyond. The roads are not yet open.',
        ),
        sign(
          'ev-ro-sign-g',
          9,
          6,
          'Read the gate sign',
          'Town Gate',
          'RENEESSA — within the wall, the city. Beyond the wall, farms, then woods. Mind the gate after dark.',
        ),
        sign('ev-ro-guard', 6, 6, 'Talk to the wall guard', 'Wall Guard', '“Half in, half out. That is the job. City behind you. Trouble ahead, when they finish the road.”'),
        sign('ev-ro-villager', 10, 8, 'Talk to a neighbour', 'Neighbour', '“Rents are cheaper this side of the wall. So are the jokes about the well.”'),
      ],
    }),
  )
}

function room(floor, wall = 'tile:plaster') {
  const ground = []
  for (let y = 0; y < H; y++) {
    const row = []
    for (let x = 0; x < W; x++) {
      if (y === 0 || y === 11 || x === 0 || x === 15) row.push('tile:city_wall')
      else if (y === 1) row.push(wall)
      else row.push(floor)
    }
    ground.push(row)
  }
  return ground
}

function stamp(ground, x, y, id) {
  ground[y][x] = id
}

/* ---------- Town Hall ---------- */
{
  const ground = room('tile:marble', 'tile:plaster')
  for (let x = 2; x <= 13; x++) stamp(ground, x, 2, 'tile:bookshelf')
  stamp(ground, 8, 2, 'tile:plaster')
  for (let x = 5; x <= 10; x++) {
    for (let y = 5; y <= 8; y++) stamp(ground, x, y, 'tile:rug_crimson')
  }
  for (let x = 6; x <= 10; x++) stamp(ground, x, 4, 'tile:counter')
  stamp(ground, 8, 10, 'tile:carpet_runner')
  stamp(ground, 8, 9, 'tile:carpet_runner')
  const objects = [
    obj('th-door', 'location:door', 8, 10, 2),
    obj('th-banner-l', 'prop:banner', 3, 1, 1),
    obj('th-banner-r', 'prop:banner', 12, 1, 1),
    obj('th-statue', 'prop:statue', 8, 3, 1),
    obj('th-torch-l', 'prop:torch', 2, 3, 1),
    obj('th-torch-r', 'prop:torch', 13, 3, 1),
    obj('th-books', 'prop:books', 3, 3, 1),
    obj('th-quill', 'prop:quill', 7, 4, 1),
    obj('th-bartholomew', 'npc:clerk', 8, 4, 2),
    obj('th-guard', 'npc:guard', 2, 9, 2),
    obj('th-noble', 'npc:noble', 12, 7, 2),
  ]
  writeMap(
    mapOf({
      id: 'town_hall',
      name: 'Town Hall',
      spawn: { x: 8, y: 9 },
      edges: { north: closed, south: closed, east: closed, west: closed },
      ground,
      objects,
      events: [
        arrival('ev-th-door', 'hall_door', 8, 9),
        warp('ev-th-exit', 8, 10, 'Leave Town Hall', 'renessa_city', 'from_town_hall', 'south'),
        choice(
          'ev-th-bart',
          8,
          4,
          'Speak with Bartholomew',
          'Bartholomew Quaren',
          'The registrar inks a line that is not yours yet. “Traveler. Renessa will have a class for you — Peddler, Troubadour, or Bandit — when the induction ledger is bound. Walk the city. Come back when the clerk has ink.”',
          [
            { label: 'Ask about papers', action: { kind: 'message', text: '“You arrived on Forrest’s ship. That is noted. Citizenship is a stamp. A class is a life. Do not mix them up.”' } },
            { label: 'Leave the desk', action: { kind: 'close' } },
          ],
        ),
        sign('ev-th-guard', 2, 9, 'Talk to the hall guard', 'Hall Guard', '“No steel drawn in the hall. The statue has heard enough speeches.”'),
        sign('ev-th-noble', 12, 7, 'Talk to the petitioner', 'Petitioner', '“I have been waiting since first bell. Bartholomew’s ink dries slower than law.”'),
      ],
    }),
  )
}

/* ---------- Bank ---------- */
{
  const ground = room('tile:polished', 'tile:plaster')
  for (let x = 2; x <= 6; x++) {
    for (let y = 2; y <= 4; y++) stamp(ground, x, y, 'tile:vault_floor')
  }
  for (let x = 9; x <= 13; x++) {
    for (let y = 2; y <= 4; y++) stamp(ground, x, y, 'tile:vault_floor')
  }
  stamp(ground, 4, 3, 'tile:gold_inlay')
  stamp(ground, 11, 3, 'tile:gold_inlay')
  for (let x = 5; x <= 10; x++) stamp(ground, x, 6, 'tile:counter')
  stamp(ground, 8, 10, 'tile:carpet_runner')
  stamp(ground, 8, 9, 'tile:carpet_runner')
  const objects = [
    obj('bd-door', 'location:door', 8, 10, 2),
    obj('bd-vault-l', 'prop:vault', 3, 2, 2),
    obj('bd-vault-r', 'prop:vault', 12, 2, 2),
    obj('bd-gold-a', 'prop:gold_bar', 4, 2, 1),
    obj('bd-gold-b', 'prop:gold_bar', 11, 2, 1),
    obj('bd-copper', 'prop:copper_bar', 5, 3, 1),
    obj('bd-coins', 'prop:coin_pile', 10, 3, 1),
    obj('bd-treasure', 'prop:treasure', 13, 3, 1),
    obj('bd-scale', 'prop:scale', 8, 6, 1),
    obj('bd-torch-l', 'prop:torch', 2, 5, 1),
    obj('bd-torch-r', 'prop:torch', 13, 5, 1),
    obj('bd-denarius', 'npc:banker', 8, 6, 2),
    obj('bd-tassilo', 'npc:teller', 6, 6, 2),
  ]
  writeMap(
    mapOf({
      id: 'bank_denarius',
      name: 'Bank of Denarius',
      spawn: { x: 8, y: 9 },
      edges: { north: closed, south: closed, east: closed, west: closed },
      ground,
      objects,
      events: [
        arrival('ev-bd-door', 'bank_door', 8, 9),
        warp('ev-bd-exit', 8, 10, 'Leave the bank', 'renessa_city', 'from_bank', 'south'),
        sign(
          'ev-bd-denarius',
          8,
          6,
          'Speak with Denarius',
          'Denarius Augustalis',
          '“Deposits are a courtesy we do not yet extend to travelers. Look at the vaults. Do not touch the vaults. The difference is the entire profession.”',
        ),
        sign(
          'ev-bd-tassilo',
          6,
          6,
          'Speak with Tassilo',
          'Tassilo Towenfort',
          '“Bars in the back are counted twice. Coins in the tray are counted until they behave. If you hear a click, it is not for you.”',
        ),
        examine('ev-bd-vault-l', 3, 2, 'Inspect the west vault', 'Iron, gold inlay, and a lock that has opinions.'),
        examine('ev-bd-vault-r', 12, 2, 'Inspect the east vault', 'A second door. Same refusal.'),
        blocked('ev-bd-vault-l-b', 3, 2, 'West vault', 'The vault does not open for curiosity.'),
        blocked('ev-bd-vault-r-b', 12, 2, 'East vault', 'The vault does not open for curiosity.'),
      ],
    }),
  )
}

/* ---------- Inn ---------- */
{
  const ground = room('tile:wood_floor', 'tile:plaster')
  for (let x = 2; x <= 5; x++) {
    for (let y = 3; y <= 5; y++) stamp(ground, x, y, 'tile:rug_navy')
  }
  for (let x = 10; x <= 13; x++) {
    for (let y = 3; y <= 5; y++) stamp(ground, x, y, 'tile:rug_crimson')
  }
  for (let y = 6; y <= 9; y++) stamp(ground, 8, y, 'tile:carpet_runner')
  for (let x = 3; x <= 6; x++) stamp(ground, x, 7, 'tile:counter')
  const objects = [
    obj('in-door', 'location:door', 8, 10, 2),
    obj('in-bed-a', 'prop:bed', 2, 3, 1),
    obj('in-bed-b', 'prop:bed', 13, 3, 1),
    obj('in-stand-a', 'prop:nightstand', 3, 3, 1),
    obj('in-stand-b', 'prop:nightstand', 12, 3, 1),
    obj('in-pillow', 'prop:pillow', 11, 4, 1),
    obj('in-barrel', 'prop:barrel', 14, 7, 1),
    obj('in-crate', 'prop:crate', 1, 8, 1),
    obj('in-mug', 'prop:mug', 3, 8, 1),
    obj('in-bottle', 'prop:bottle', 5, 8, 1),
    obj('in-stool-a', 'prop:stool', 4, 8, 1),
    obj('in-stool-b', 'prop:stool', 10, 8, 1),
    obj('in-lantern', 'prop:lantern', 8, 2, 1),
    obj('in-mercato', 'npc:innkeep', 5, 7, 2),
    obj('in-hilde', 'npc:cook', 12, 7, 2),
    obj('in-ernal', 'npc:drunk', 10, 8, 2),
  ]
  writeMap(
    mapOf({
      id: 'the_inn',
      name: 'The Inn',
      spawn: { x: 8, y: 9 },
      edges: { north: closed, south: closed, east: closed, west: closed },
      ground,
      objects,
      events: [
        arrival('ev-in-door', 'inn_door', 8, 9),
        warp('ev-in-exit', 8, 10, 'Leave the inn', 'renessa_city', 'from_inn', 'south'),
        choice(
          'ev-in-mercato',
          5,
          7,
          'Speak with Mercato',
          'Mercato Spilsbury',
          'The innkeeper wipes a mug that was already clean. “Beds are upstairs in spirit and downstairs in fact. Rest here and the day will move.”',
          [
            {
              label: 'Take a room',
              action: {
                kind: 'rest',
                text: 'You sleep. The inn keeps its promises: the ache leaves, and this is where you will return.',
                setSpawn: true,
              },
            },
            { label: 'Not tonight', action: { kind: 'close' } },
          ],
        ),
        shop('ev-in-hilde', 12, 7, 'Trade with Hildegarde', 'inn_kitchen', 'Hildegarde Brewer points at the pot as if it has a name.'),
        sign(
          'ev-in-ernal',
          10,
          8,
          'Talk to Ernald',
          'Ernald Beers',
          '“The well. People dare it. I dared a second pint instead. Smarter. Also, the alley west of the plaza has a woman who does not want to be found by farms.”',
        ),
        examine('ev-in-bed-a', 2, 3, 'Look at the west bed', 'Wool blanket, honest lumps, a nightstand with a burned-down stub.'),
        examine('ev-in-bed-b', 13, 3, 'Look at the east bed', 'The nicer mattress. Still not nice.'),
      ],
    }),
  )
}

/* ---------- Smith ---------- */
{
  const ground = room('tile:stone', 'tile:brick')
  for (let x = 6; x <= 9; x++) {
    for (let y = 3; y <= 5; y++) stamp(ground, x, y, 'tile:brick')
  }
  for (let x = 3; x <= 6; x++) stamp(ground, x, 7, 'tile:counter')
  const objects = [
    obj('sm-door', 'location:door', 8, 10, 2),
    obj('sm-fire', 'prop:campfire', 8, 4, 1),
    obj('sm-anvil', 'prop:anvil', 9, 5, 1),
    obj('sm-barrel', 'prop:barrel', 3, 5, 1),
    obj('sm-crate', 'prop:crate', 12, 5, 1),
    obj('sm-copper', 'prop:copper_bar', 4, 5, 1),
    obj('sm-gold', 'prop:gold_bar', 13, 6, 1),
    obj('sm-sack', 'prop:sack', 2, 8, 1),
    obj('sm-lantern', 'prop:lantern', 11, 3, 1),
    obj('sm-greta', 'npc:smith', 5, 7, 2),
  ]
  writeMap(
    mapOf({
      id: 'tongs_and_hammer',
      name: 'Tongs & Hammer',
      spawn: { x: 8, y: 9 },
      edges: { north: closed, south: closed, east: closed, west: closed },
      ground,
      objects,
      events: [
        arrival('ev-sm-door', 'smith_door', 8, 9),
        warp('ev-sm-exit', 8, 10, 'Leave the smithy', 'renessa_city', 'from_smith', 'south'),
        shop('ev-sm-greta', 5, 7, 'Trade with Greta', 'tongs_and_hammer', 'Greta Mansell does not look up from the iron. You are expected to know why.'),
        examine('ev-sm-anvil', 9, 5, 'Look at the anvil', 'Scarred, level, and older than Greta’s patience.'),
        examine('ev-sm-fire', 8, 4, 'Look at the forge', 'Coal, tongs, and a heat that does not care about your arrival.'),
      ],
    }),
  )
}

/* ---------- Cabin ---------- */
{
  const ground = room('tile:wood_floor', 'tile:building')
  for (let x = 5; x <= 10; x++) {
    for (let y = 4; y <= 8; y++) stamp(ground, x, y, 'tile:wood_floor')
  }
  stamp(ground, 7, 5, 'tile:rug_navy')
  stamp(ground, 8, 5, 'tile:rug_navy')
  stamp(ground, 8, 8, 'tile:boardwalk')
  const objects = [
    obj('sc-door', 'location:door', 8, 8, 2),
    obj('sc-bed', 'prop:bed', 6, 5, 1),
    obj('sc-stand', 'prop:nightstand', 7, 5, 1),
    obj('sc-crate', 'prop:crate', 10, 5, 1),
    obj('sc-barrel', 'prop:barrel', 10, 6, 1),
    obj('sc-rope', 'prop:rope', 5, 7, 1),
    obj('sc-lantern', 'prop:lantern', 9, 4, 1),
    obj('sc-books', 'prop:books', 5, 4, 1),
    obj('sc-wheel', 'prop:wheel', 11, 4, 1),
    obj('sc-hatch', 'prop:hatch', 6, 7, 1),
  ]
  writeMap(
    mapOf({
      id: 'ship_cabin',
      name: "Lindon's Cabin",
      spawn: { x: 8, y: 7 },
      edges: { north: closed, south: closed, east: closed, west: closed },
      ground,
      objects,
      events: [
        arrival('ev-sc-door', 'cabin_door', 8, 7),
        warp('ev-sc-exit', 8, 8, 'Back to the docks', 'renessa_docks', 'from_cabin', 'south'),
        blocked('ev-sc-hatch', 6, 7, 'Cabin hatch', 'The hatch to the hold is barred from this side as well.'),
        examine('ev-sc-hatch-look', 6, 7, 'Inspect the cabin hatch', 'Lindon was not joking. The hold stays shut.'),
        examine('ev-sc-bed', 6, 5, 'Look at the bunk', 'A narrow bunk, a chart stuffed under the mattress, salt in the wool.'),
        examine('ev-sc-books', 5, 4, 'Look at the shelf', 'Coastal logs and one book that is not about coasts.'),
      ],
    }),
  )
}

/* ---------- Well cellar ---------- */
{
  const legend = {
    '#': 'tile:cave_wall',
    '.': 'tile:cave',
    m: 'tile:cave_moss',
    w: 'tile:water_dark',
    b: 'tile:brick',
  }
  const ground = paint(legend, [
    '################',
    '################',
    '####........####',
    '####..mmmm..####',
    '###...mmmm...###',
    '###..mmwwmm..###',
    '###...mmmm...###',
    '####..mmmm..####',
    '####........####',
    '####........####',
    '################',
    '################',
  ])
  const objects = [
    obj('wc-stairs', 'location:stairs_up', 8, 9, 2),
    obj('wc-bone', 'prop:bone', 5, 5, 1),
    obj('wc-web-a', 'prop:web', 10, 4, 1),
    obj('wc-web-b', 'prop:web', 4, 3, 1),
    obj('wc-chest', 'prop:chest', 11, 6, 1),
    obj('wc-barrel', 'prop:barrel', 4, 7, 1),
    obj('wc-crate', 'prop:crate', 5, 8, 1),
    obj('wc-coins', 'prop:coin_pile', 10, 7, 1),
    obj('wc-torch', 'prop:torch', 6, 3, 1),
  ]
  writeMap(
    mapOf({
      id: 'well_cellar',
      name: 'Well Cellar',
      spawn: { x: 8, y: 8 },
      edges: { north: closed, south: closed, east: closed, west: closed },
      ground,
      objects,
      events: [
        arrival('ev-wc-stairs', 'well_stairs', 8, 8),
        warp('ev-wc-exit', 8, 9, 'Climb the well', 'renessa_city', 'from_well', 'south'),
        loot(
          'ev-wc-chest',
          11,
          6,
          'Search the chest',
          [
            { itemId: 'copper_bar', faceMin: 1, faceMax: 14, qty: '1' },
            { itemId: 'seashell', faceMin: 15, faceMax: 19, qty: '1d2' },
            { itemId: 'silver_bar', faceMin: 20, faceMax: 20, qty: '1' },
          ],
          'Dripping wood and nothing else.',
        ),
        examine('ev-wc-water', 8, 5, 'Look into the pool', 'Rainwater that forgot the sky. Something metal glints and then thinks better of it.'),
        examine('ev-wc-web', 10, 4, 'Look at the web', 'Thick enough to be a curtain. Nobody has swept down here on purpose.'),
      ],
    }),
  )
}

console.log('Wrote Renessa maps.')
