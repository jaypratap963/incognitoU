export const INTERESTS = [
  { id: 'music', label: 'Music' },
  { id: 'bollywood', label: 'Bollywood' },
  { id: 'series', label: 'Series & movies' },
  { id: 'books', label: 'Books' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'cricket', label: 'Cricket' },
  { id: 'travel', label: 'Travel' },
  { id: 'coding', label: 'Coding' },
  { id: 'art', label: 'Art' },
  { id: 'food', label: 'Food' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'anime', label: 'Anime' },
  { id: 'startups', label: 'Startups' },
  { id: 'exams', label: 'Study talk' },
] as const;

export const INTEREST_IDS = INTERESTS.map((i) => i.id) as [string, ...string[]];
export const MAX_INTERESTS = 5;

export const GENDERS = [
  { id: 'f', label: 'Girl' },
  { id: 'm', label: 'Boy' },
  { id: 'other', label: 'Non-binary / other' },
] as const;

export const INTENTS = [
  { id: 'chat', label: 'Just chat' },
  { id: 'friends', label: 'Make friends' },
  { id: 'open', label: 'Open to anything' },
] as const;
