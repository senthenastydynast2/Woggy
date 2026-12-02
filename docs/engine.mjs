export function readDictionary(source) {
  const words = new Map();
  for (const line of source.split(/\r?\n/)) {
    const entry = line.trim().match(/^(\S+)\s*(.*)$/);
    if (entry) words.set(entry[1].toUpperCase(), entry[2]);
  }
  const prefixes = new Set();
  for (const word of words.keys()) {
    for (let length = 1; length < word.length; length++) {
      prefixes.add(word.slice(0, length));
    }
  }
  return { words, prefixes };
}

const neighbors = Array.from({ length: 16 }, (_, tile) =>
  Array.from({ length: 16 }, (_, index) => index).filter(index =>
    tile !== index &&
    Math.abs(Math.floor(tile / 4) - Math.floor(index / 4)) <= 1 &&
    Math.abs(tile % 4 - index % 4) <= 1
  )
);

export function randomBoard(rules, random = Math.random) {
  const pool = Object.entries(rules.weights).flatMap(([letter, weight]) =>
    Array(weight).fill(letter)
  );
  return Array.from({ length: 16 }, () => pool[Math.floor(random() * pool.length)]);
}

export function rotate(board) {
  return board.map((_, index) => board[(3 - index % 4) * 4 + Math.floor(index / 4)]);
}

export function wordScore(word, rules) {
  const base = [...word].reduce((sum, letter) => sum + (rules.values[letter] ?? 0) * 10, 0);
  return word.length < 3 ? 0 :
    Math.trunc(base * (word.length >= 12 ? 30 : rules.multipliers[word.length]));
}

export function analyzeBoard(board, dictionary, rules) {
  const scores = new Map();
  function visit(index, prefix, visited) {
    const word = prefix + board[index];
    if (word.length >= 3 && dictionary.words.has(word)) {
      scores.set(word, wordScore(word, rules));
    }
    if (!dictionary.prefixes.has(word)) return;
    const used = visited | (1 << index);
    for (const next of neighbors[index]) {
      if (!(used & (1 << next))) visit(next, word, used);
    }
  }
  board.forEach((_, index) => visit(index, "", 0));
  const potential = [...scores.values()].reduce((sum, score) => sum + score, 0);
  const [, name, , tier] = rules.classes.find(([limit]) => limit === null || potential <= limit);
  return { scores, potential, name, tier, seconds: rules.timers[tier] };
}

export function finishRound(round, entries, dictionary, rules) {
  const found = new Set([...entries].filter(word => round.scores.has(word)));
  const scores = [...round.scores];
  const best = scores.reduce((max, [, score]) => Math.max(max, score), 0);
  const longest = scores.reduce((max, [word]) => Math.max(max, word.length), 0);
  const valid = [...found];
  const monster = valid.some(word => word.length === 15 || word.length === 16);
  const badges = [];
  if (!monster && valid.some(word => round.scores.get(word) === best)) badges.push("Homerun");
  if (!monster && valid.some(word => word.length === longest)) badges.push("Eagle Eye");
  if (valid.length >= rules.hogger[round.tier]) badges.push("Word Hogger");
  if (valid.filter(word => dictionary.words.get(word).toLowerCase().includes("an offensive word")).length >= 3) {
    badges.push("Pottymouth");
  }
  if (valid.filter(word => word.length >= 7).length >= 5) badges.push("Heavyweight");
  if (valid.filter(word => dictionary.words.get(word).includes("adj.") &&
    /Natural de|De un pueblo/.test(dictionary.words.get(word))).length >= 3) {
    badges.push("Explorador Mundial");
  }
  if (valid.filter(word => /malson\.|vulg\.|despect\./.test(dictionary.words.get(word))).length >= 3) {
    badges.push("Majadero");
  }
  if (monster) badges.push("Word Monster");

  const base = valid.reduce((sum, word) => sum + round.scores.get(word), 0);
  const bonus = badges.reduce(score => Math.trunc(score * 1.05), base);
  const handicap = rules.handicaps[round.tier] ?? 0;
  const total = bonus + Math.trunc(bonus * handicap / 100);
  const adjusted = scores.reduce((sum, [word, score]) =>
    sum + (word.length >= 10 ? 0 : word.length >= 8 ? score / 2 : score), 0);
  const ratio = Math.min(1, Math.trunc(total / Math.max(1, adjusted) * 100) / 100);
  const rankRatio = Math.ceil(ratio * 1000) / 1000;
  const [, [rank, , verdict]] = rules.ranks.find(([limit]) => rankRatio <= limit);
  return { found, badges, base, handicap, total, rank, verdict };
}
