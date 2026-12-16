/* Character data shown on the select screen.  Numbers are placeholders for the UI – edit freely. */
export const ROSTER = [
  {
    id: 'goku', name: 'Son Goku', epithet: 'Saiyan Warrior', level: 1, health: 15200, atk: 565,
    abilities: [['1', 'Kamehameha'], ['2', 'Meteor Combination'], ['3', 'Instant Transmission'], ['4', 'Spirit Bomb']],
    cooldowns: [15, 12, 18, 25],
    resist: [105, 95, 100],                       // physical resistances
    elements: [95, 95, 95, 95, 105, 95],          // flame, bolt, frost, wind, star, void
    color: '#ff9a3c',
  },
  {
    id: 'garou', name: 'Cosmic Garou', epithet: 'Hero Hunter', level: 1, health: 14100, atk: 612,
    abilities: [['1', 'Water Stream Rock Smashing Fist'], ['2', 'Nuclear Fission Strike'], ['3', 'Hyperspace Gate'], ['4', 'Mode: Serious Punch']],
    cooldowns: [14, 16, 18, 26],
    resist: [95, 105, 105],
    elements: [95, 105, 95, 100, 95, 115],
    color: '#5fb8ff',
  },
];
export const ELEMENTS = ['flame', 'bolt', 'frost', 'wind', 'star', 'void'];
export const LOCKED_BEFORE = 5, LOCKED_AFTER = 5;     // greyed roster slots shown around the playable fighters
