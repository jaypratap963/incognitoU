import { randomInt } from 'node:crypto';

export const ADJECTIVES = [
  'Quiet', 'Sleepy', 'Cosmic', 'Gentle', 'Curious', 'Mellow', 'Sunny', 'Midnight', 'Velvet', 'Breezy',
  'Cozy', 'Dreamy', 'Fuzzy', 'Golden', 'Hazy', 'Jolly', 'Lucky', 'Misty', 'Nimble', 'Playful',
  'Silver', 'Stormy', 'Tiny', 'Wandering', 'Witty', 'Amber', 'Brave', 'Calm', 'Clever', 'Daring',
];
export const ANIMALS = [
  'Panda', 'Otter', 'Fox', 'Owl', 'Koala', 'Falcon', 'Lynx', 'Heron', 'Gecko', 'Tiger',
  'Dolphin', 'Hedgehog', 'Peacock', 'Sparrow', 'Turtle', 'Wolf', 'Bison', 'Crane', 'Lemur', 'Moose',
  'Parrot', 'Penguin', 'Rabbit', 'Raven', 'Seal', 'Swan', 'Yak', 'Zebra', 'Mynah', 'Langur',
];

export function generateAlias(rng: (max: number) => number = (m) => randomInt(0, m)): string {
  const a = ADJECTIVES[rng(ADJECTIVES.length)] ?? 'Quiet';
  const b = ANIMALS[rng(ANIMALS.length)] ?? 'Panda';
  return `${a} ${b}`;
}
