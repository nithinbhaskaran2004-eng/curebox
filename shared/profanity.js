// Shared word filter for the browser form and the Worker API.
// The browser warns early; the Worker always checks again on the server.

export const PROFANITY = [
  'arse',
  'arsehole',
  'asshat',
  'asshole',
  'asswipe',
  'bastard',
  'bastards',
  'bitch',
  'bitches',
  'bitchy',
  'blowjob',
  'bollocks',
  'boner',
  'boob',
  'boobs',
  'bullshit',
  'chink',
  'chinks',
  'cock',
  'cocksucker',
  'coon',
  'coons',
  'crap',
  'cunt',
  'cunts',
  'dick',
  'dickhead',
  'dicks',
  'dildo',
  'dipshit',
  'douche',
  'douchebag',
  'dumbass',
  'dyke',
  'fag',
  'faggot',
  'faggots',
  'fags',
  'fuck',
  'fuckface',
  'fucked',
  'fucker',
  'fuckhead',
  'fucking',
  'fuckwit',
  'gangbang',
  'handjob',
  'horny',
  'idiot',
  'idiots',
  'imbecile',
  'imbeciles',
  'jackass',
  'jerkoff',
  'jizz',
  'kike',
  'kikes',
  'loser',
  'losers',
  'moron',
  'moronic',
  'morons',
  'motherfuck',
  'motherfucker',
  'motherfucking',
  'nigga',
  'niggas',
  'nigger',
  'niggers',
  'nutsack',
  'orgasm',
  'penis',
  'piss',
  'pissed',
  'pissing',
  'porn',
  'porno',
  'prick',
  'pube',
  'pussy',
  'rape',
  'raped',
  'rapist',
  'retard',
  'retarded',
  'scumbag',
  'semen',
  'sexting',
  'shit',
  'shits',
  'shitty',
  'slut',
  'sluts',
  'spic',
  'spics',
  'spunk',
  'tits',
  'titties',
  'tranny',
  'trannies',
  'twat',
  'twats',
  'vagina',
  'wank',
  'wanker',
  'wetback',
  'whore',
  'whores',
]

export const ABUSE_PHRASES = [
  'go die',
  'hate you',
  'hope you die',
  'ill kill you',
  'kill you',
  'kill yourself',
  'kys',
  'nobody likes you',
  'no one likes you',
  'shut up',
  'shut your mouth',
  'screw you',
  'you are an idiot',
  'you are stupid',
  'you are ugly',
  'you are worthless',
  'you suck',
  'youre an idiot',
  'youre stupid',
  'youre ugly',
  'youre worthless',
]

export function normalizeForFilter(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/\$/g, 's')
    .replace(/@/g, 'a')
    .replace(/[^a-z0-9\s*!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeRegex(char) {
  return char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// A masked letter (* or !) counts as any single letter, so "f*ck" is caught too.
function termPattern(term) {
  return term
    .split('')
    .map((char) => (char === ' ' ? '\\s+' : `(?:${escapeRegex(char)}|[*!])`))
    .join('')
}

function hasTerm(text, term) {
  return new RegExp(`(^|[^a-z0-9*!])${termPattern(term)}([^a-z0-9*!]|$)`).test(text)
}

// Returns the first vulgar or abusive term found, or an empty string.
export function detectAbuse(...parts) {
  const text = parts.map(normalizeForFilter).join(' ')
  if (!text) return ''
  for (const word of PROFANITY) {
    if (hasTerm(text, word)) return word
  }
  for (const phrase of ABUSE_PHRASES) {
    if (hasTerm(text, phrase)) return phrase
  }
  return ''
}
