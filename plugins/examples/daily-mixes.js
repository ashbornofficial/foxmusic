/*!vm-plugin
{
  "id": "daily-mixes",
  "name": "Daily Mixes",
  "version": "1.0.0",
  "author": "Fox Music",
  "description": "Adds a row to Home with five mood mixes that change every day.",
  "permissions": ["home"]
}
*/
// A plugin is just code that talks to `api`. This one only adds a Home row (permission "home").
// Items with a "query" play the first YouTube result for that search when clicked.
const MOODS = [
  ['Focus', 'deep focus instrumental study music'],
  ['Energy', 'workout energy hits mix'],
  ['Chill', 'chill vibes playlist'],
  ['Throwback', '2000s throwback hits'],
  ['Late night', 'late night drive synthwave'],
  ['Feel good', 'feel good happy songs'],
  ['Acoustic', 'acoustic covers chill'],
];

const day = new Date().getDay();
const items = [0, 1, 2, 3, 4]
  .map((k) => MOODS[(day + k) % MOODS.length])
  .map(([title, query]) => ({ title, subtitle: 'Mix for today', query }));

api.home.setShelf({ id: 'today', title: 'Your mixes for today', subtitle: 'From the Daily Mixes plugin', items });
