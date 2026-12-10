/** URL of a file in /public (works in vite dev and in the packaged file:// build). */
export const asset = (p) => import.meta.env.BASE_URL + p;

/** Mood mixes shown under "Made For You" / Discover. Each plays a YouTube search.
 *  tag = the small label, c = the colour of the card's glow, when = the parts of the day it suits best. */
export const MIXES = [
  { id: 'chill', title: 'Chill Vibes', tag: 'Relax', sub: 'Sunset & easy listening', q: 'chill vibes relaxing music mix', img: 'ui/mix-chill.jpg', c: '#ff7a3d', when: ['evening'] },
  { id: 'focus', title: 'Focus Flow', tag: 'Focus', sub: 'Deep work, no distractions', q: 'focus flow electronic study music', img: 'ui/mix-focus.jpg', c: '#3dc8ff', when: ['morning', 'afternoon'] },
  { id: 'gaming', title: 'Gaming Energy', tag: 'Energy', sub: 'EDM & game-night beats', q: 'gaming music edm mix', img: 'ui/mix-gaming.jpg', c: '#b13dff', when: ['evening', 'night'] },
  { id: 'lofi', title: 'Lo-Fi Beats', tag: 'Lo-Fi', sub: 'Beats to relax & study', q: 'lofi hip hop beats to relax study', img: 'ui/mix-lofi.jpg', c: '#d0587f', when: ['afternoon', 'night'] },
  { id: 'sad', title: 'Sad Vibes', tag: 'Mood', sub: 'Rainy-day feelings', q: 'sad emotional songs playlist', img: 'ui/mix-sad.jpg', c: '#6f8fd8', when: ['night'] },
  { id: 'hits', title: 'Top Hits', tag: 'Pop', sub: 'The biggest songs right now', q: 'top hits 2025 playlist', img: 'ui/mix-hits.jpg', c: '#ff7a3d', when: ['afternoon', 'evening'] },
  { id: 'workout', title: 'Workout Boost', tag: 'Energy', sub: 'Pump it up', q: 'workout gym motivation music', img: 'ui/mix-workout.jpg', c: '#ff5e3d', when: ['morning', 'afternoon'] },
  { id: 'party', title: 'Party Starters', tag: 'Dance', sub: 'Get the party going', q: 'party dance hits playlist', img: 'ui/mix-party.jpg', c: '#ff3dd5', when: ['evening', 'night'] },
  { id: 'romance', title: 'Romantic', tag: 'Love', sub: 'Songs for the heart', q: 'romantic love songs playlist', img: 'ui/mix-romance.jpg', c: '#ff5c8a', when: ['evening', 'night'] },
  { id: 'indie', title: 'Indie Mornings', tag: 'Indie', sub: 'Soft, sunny starts', q: 'indie folk morning playlist', img: 'ui/mix-indie.jpg', c: '#ffb069', when: ['morning'] },
  { id: 'sleep', title: 'Sleep Sounds', tag: 'Calm', sub: 'Drift off slowly', q: 'sleep music calm relaxing', img: 'ui/mix-sleep.jpg', c: '#4a6bff', when: ['night'] },
  { id: 'throw', title: 'Throwback 2000s', tag: 'Retro', sub: 'Hits you remember', q: '2000s throwback hits', img: 'ui/mix-throw.jpg', c: '#3dd6c8', when: ['afternoon', 'evening'] },
];

export const dayPart = (d = new Date()) => {
  const h = d.getHours();
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night';
};

/** The mixes ordered for this moment: the ones that suit the time of day come first (flagged `now`). */
export const mixesForNow = () => {
  const part = dayPart();
  const fits = MIXES.filter((m) => m.when.includes(part)).map((m) => ({ ...m, now: true }));
  return [...fits, ...MIXES.filter((m) => !m.when.includes(part))];
};

export const RADIOS = [
  { id: 'r1', title: 'Lofi Radio', sub: 'Live • 24/7', q: 'lofi hip hop radio live', grad: 'linear-gradient(135deg,#ff7ab8,#7a4dff)' },
  { id: 'r2', title: 'Synthwave FM', sub: 'Retro • Neon', q: 'synthwave radio live', grad: 'linear-gradient(135deg,#3d6bff,#b13dff)' },
  { id: 'r3', title: 'Jazz Café', sub: 'Smooth • Calm', q: 'jazz cafe radio live', grad: 'linear-gradient(135deg,#f2a65a,#7a3d2a)' },
  { id: 'r4', title: 'Bollywood Hits', sub: 'Hindi • Popular', q: 'bollywood hits songs jukebox', grad: 'linear-gradient(135deg,#ff5e7e,#ff9d3d)' },
  { id: 'r5', title: 'Classical Focus', sub: 'Piano • Strings', q: 'classical music for focus', grad: 'linear-gradient(135deg,#4dd0c8,#2a5d9e)' },
  { id: 'r6', title: 'Anime OST', sub: 'Openings • Scores', q: 'anime openings playlist', grad: 'linear-gradient(135deg,#b46bff,#ff6bd5)' },
];
