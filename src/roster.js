/* Character data shown on the select screen.  Numbers are placeholders for the UI – edit freely. */
export const ROSTER = [
  {
    id: 'goku', name: 'Son Goku', epithet: 'Saiyan Warrior', level: 1, health: 15000, atk: 565,
    abilities: [['X', 'Kamehameha'], ['Y', 'Meteor Combination'], ['B', 'Instant Transmission'], ['A', 'Spirit Bomb']],
    skills: [{ name: 'Kamehameha', short: 'Kame', icon: 'kame', cd: 15 }, { name: 'Meteor Combination', short: 'Meteor', icon: 'meteor', cd: 12 }, { name: 'Instant Transmission', short: 'Transmit', icon: 'instant', cd: 18 }, { name: 'Spirit Bomb', short: 'Bomb', icon: 'spirit', cd: 25 }],
    resist: [105, 95, 100],                       // physical resistances
    elements: [95, 95, 95, 95, 105, 95],          // flame, bolt, frost, wind, star, void
    color: '#ff9a3c',
  },
  {
    id: 'garou', name: 'Cosmic Garou', epithet: 'Hero Hunter', level: 1, health: 15000, atk: 612,
    abilities: [['X', 'Water Stream Rock Smashing Fist'], ['Y', 'Nuclear Fission Strike'], ['B', 'Hyperspace Gate'], ['A', 'Serious Punch']],
    skills: [{ name: 'Water Stream Rock Smashing Fist', short: 'Water', icon: 'water', cd: 14 }, { name: 'Nuclear Fission Strike', short: 'Fission', icon: 'fission', cd: 16 }, { name: 'Hyperspace Gate', short: 'Gate', icon: 'gate', cd: 18 }, { name: 'Mode: Serious Punch', short: 'Serious', icon: 'serious', cd: 26 }],
    resist: [95, 105, 105],
    elements: [95, 105, 95, 100, 95, 115],
    color: '#5fb8ff',
  },
  {
    id:'miku',name:'Hatsune Miku',epithet:'Encore Overdrive',level:1,health:10000,atk:610,
    abilities:[['X','Melody Pulse'],['Y','Encore Baton Rush'],['B','High-Note Vortex'],['A','Beat Drop Slam']],
    skills:[
      {name:'Melody Pulse',short:'Pulse',icon:'note',cd:7},
      {name:'Encore Baton Rush',short:'Rush',icon:'meteor',cd:9},
      {name:'High-Note Vortex',short:'Vortex',icon:'gate',cd:9},
      {name:'Beat Drop Slam',short:'Slam',icon:'star',cd:11}
    ],
    resist:[80,80,80],elements:[84,90,105,120,100,83],color:'#39c5bb'
  },
  {
    id:'gon',name:'Gon Freecss',epithet:'Hunter × Hunter',level:1,health:12500,atk:585,
    abilities:[['X','Fishing Rod Snag & Yank'],['Y','Jajanken: Rock'],['B','Jajanken: Scissors'],['A','Jajanken: Paper']],
    skills:[
      {name:'Fishing Rod Snag & Yank',short:'Snag',icon:'water',cd:7},
      {name:'Jajanken: Rock (Guu)',short:'Rock',icon:'fission',cd:9},
      {name:'Jajanken: Scissors (Chii)',short:'Scissors',icon:'meteor',cd:8},
      {name:'Jajanken: Paper (Paa)',short:'Paper',icon:'kame',cd:7}
    ],
    resist:[110,94,92],elements:[94,90,95,105,110,105],color:'#7df368'
  },
];
export const ELEMENTS = ['flame', 'bolt', 'frost', 'wind', 'star', 'void'];
export const LOCKED_BEFORE = 5, LOCKED_AFTER = 5;     // greyed roster slots shown around the playable fighters
