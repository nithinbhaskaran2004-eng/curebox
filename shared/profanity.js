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

// Common Cyrillic and Greek letters that look like Latin ones.
const CONFUSABLES = {
  а: 'a',
  в: 'b',
  е: 'e',
  ё: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'u',
  х: 'x',
  і: 'i',
  ї: 'i',
  ѕ: 's',
  ԁ: 'd',
  ԛ: 'q',
  α: 'a',
  β: 'b',
  ε: 'e',
  ζ: 'z',
  η: 'n',
  ι: 'i',
  κ: 'k',
  μ: 'm',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
  ω: 'w',
}

const CONFUSABLE_RE = new RegExp(`[${Object.keys(CONFUSABLES).join('')}]`, 'g')

// Join runs like "f u c k" or "f * c k" where each letter stands alone.
// Ordinary words that happen to sit next to each other are left alone.
function joinSpelledOutLetters(text) {
  const tokens = text.split(' ')
  const result = []
  let run = []
  const flush = () => {
    if (run.length >= 3) result.push(run.join(''))
    else result.push(...run)
    run = []
  }
  for (const token of tokens) {
    if (/^[a-z*!]$/.test(token)) {
      run.push(token)
    } else {
      flush()
      result.push(token)
    }
  }
  flush()
  return result.join(' ')
}

export function normalizeForFilter(text) {
  let value = String(text || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    // Drop zero-width, bidi and other invisible formatting characters.
    .replace(/[\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(CONFUSABLE_RE, (char) => CONFUSABLES[char] || char)
    .replace(/['’`]/g, '')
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
  value = joinSpelledOutLetters(value)
  // "fuuuck" should still match "fuck".
  return value.replace(/([a-z*!])\1{2,}/g, '$1')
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
  // Also catch "killyourself" when a phrase was typed without spaces.
  const compactText = text.replace(/\s+/g, '')
  for (const phrase of ABUSE_PHRASES) {
    if (phrase.includes(' ') && hasTerm(compactText, phrase.replace(/\s+/g, ''))) return phrase
  }
  return ''
}
