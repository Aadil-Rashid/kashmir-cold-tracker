// Every threshold and every warning text lives here, so they are easy to change.

export const LIMITS = {
  // Words beside a temperature: the first one whose "above" the temperature passes.
  words: [
    { above: 10, key: "mild", word: "Mild", icon: "sun" },
    { above: 0, key: "cold", word: "Cold", icon: "breeze" },
    { from: -5, key: "freezing", word: "Freezing", icon: "flake" },
    { from: -10, key: "verycold", word: "Very cold", icon: "flakes" },
    { from: -Infinity, key: "danger", word: "Dangerously cold", icon: "alert" },
  ],
  carbonMonoxideBelow: 0,
  pipesBelow: -5,
  blackIceBelow: -5,
  severeBelow: -10,
  forecastBadgeBelow: -5,

  snow: { mostLikely: 70, likely: 40, smallChance: 40, smallChanceTemp: 1 },
  eveningHour: 18, // from this hour, talk about tonight / tomorrow

  bestTime: { from: 9, to: 17, minTemp: 1, hourBeforeAbove: 0, chanceBelow: 40, hideWhenLowAbove: 2 },

  air: { okay: 100, notGood: 150, bad: 200 },
  airTomorrow: { from: 6, to: 18 },
  // The coloured air number under "See more". The limits match the air lines above.
  aqiBands: [
    { upTo: 50, key: "good", word: "Good" },
    { upTo: 100, key: "fair", word: "Okay" },
    { upTo: 150, key: "poor", word: "Not good" },
    { upTo: 200, key: "bad", word: "Bad" },
    { upTo: Infinity, key: "worst", word: "Very bad" },
  ],

  staleHours: 36,
  liveCacheMinutes: 30,
  outsideKashmirKm: 50,
};

export const TEXT = {
  estimate: "This is an estimate. The real temperature may be a little different.",
  noData: "No data",

  carbonMonoxide: {
    title: "Never sleep with a bukhari, charcoal or a gas heater burning in a closed room.",
    body: "Put it out or take it outside before you sleep, and keep fresh air coming in while it burns. " +
      "Carbon monoxide has no smell. If anyone gets a headache, dizziness or vomiting, " +
      "get everyone outside into fresh air and get medical help at once.",
  },
  // Most serious first.
  severe: {
    title: "Severe cold tonight.",
    body: "Stay inside and keep warm. Check on elderly people, babies and livestock.",
  },
  blackIce: {
    title: "Black ice is likely on roads in the morning. Drive slowly.",
    body: "Black ice: thin ice on the road that is hard to see.",
  },
  pipes: {
    title: "Pipes may freeze tonight. Drain them or leave a tap dripping.",
    body: "",
  },

  snow: {
    now: "Snowing now",
    mostLikely: "Most likely",
    likely: "Likely",
    smallChance: "Small chance",
    notLikely: "Not likely",
    rain: "Not likely. Rain is expected instead.",
  },

  bestTime: {
    lead: "Best time for elders and children",
    iceBefore: "Roads may be icy before that.",
    shade: "Watch for ice in the shade.",
    stay: {
      today: "Better to stay home today if you can.",
      tomorrow: "Better to stay home tomorrow if you can.",
    },
    ifYouMust: "If you must go out, wear shoes with good grip and take someone with you.",
  },

  air: {
    okay: "Air: okay",
    notGood: {
      today: "Air is not good today. Elders, children and people with breathing problems should spend less time outside.",
      tomorrow: "Air may not be good tomorrow. Elders, children and people with breathing problems should spend less time outside.",
    },
    bad: { today: "Bad air today. Skip the morning walk.", tomorrow: "Bad air tomorrow. Skip the morning walk." },
    veryBad: { today: "Very bad air today. Stay inside if you can.", tomorrow: "Very bad air tomorrow. Stay inside if you can." },
  },
};

export const CHILLAI = [
  { name: "Chillai Kalan", start: "12-21", days: 40, about: "the 40 coldest days of winter" },
  { name: "Chillai Khurd", start: "01-30", days: 20, about: "the 20 cold days after Chillai Kalan" },
  { name: "Chillai Bachha", start: "02-19", days: 10, about: "the last 10 cold days of winter" },
];
