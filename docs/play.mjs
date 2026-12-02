import { analyzeBoard, finishRound, randomBoard, readDictionary, rotate } from "./engine.mjs";

const $ = id => document.getElementById(id);
const tileArt = name => `./art/tiles/${name}.png`;
const badgeArt = name => `./art/badges/${name}.png`;
const badgeNames = {
  Homerun: "homerun", "Eagle Eye": "eagleeye", "Word Hogger": "wordhogger",
  Pottymouth: "pottymouth", Heavyweight: "heavyweight", "Word Monster": "superword",
  "Explorador Mundial": "exploradormundial", Majadero: "majadero"
};
const boardTiles = Array.from({ length: 16 }, () => {
  const tile = document.createElement("img");
  tile.className = "tile";
  return tile;
});
$("board").append(...boardTiles);

let dictionary;
let rules;
let round;
let ticker;

async function fetchAsset(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response;
}

async function start() {
  const button = $("start");
  button.disabled = true;
  $("loading").textContent = "Loading Woggy’s dictionary…";
  try {
    if (!dictionary) {
      const [ruleData, wordData] = await Promise.all([
        fetchAsset("./data/rules.json").then(response => response.json()),
        fetchAsset("./data/OTCWL69.txt").then(response => response.text())
      ]);
      rules = ruleData;
      dictionary = readDictionary(wordData);
    }
    const board = randomBoard(rules);
    const analysis = analyzeBoard(board, dictionary, rules);
    clearInterval(ticker);
    round = {
      ...analysis, board, entries: new Set(),
      deadline: performance.now() + analysis.seconds * 1000,
      paused: null
    };
    $("setup").hidden = true;
    $("results").hidden = true;
    $("game").hidden = false;
    const tier = round.tier;
    const tint = [1, 2, 3].includes(tier) ? 10 :
      [4, 5, 6, 32].includes(tier) ? 15 : [7, 8, 9, 31].includes(tier) ? 20 :
      [29, 30].includes(tier) ? 25 : 40;
    $("game").style.setProperty("--round-color", `color-mix(in srgb, ${rules.colors[tier]}, white ${tint}%)`);
    $("word").value = "";
    $("feedback").textContent = "";
    drawBoard();
    drawEntries();
    updateControls();
    tick();
    ticker = window.setInterval(tick, 100);
    $("word").focus();
    $("loading").textContent = "";
  } catch (error) {
    console.error(error);
    $("loading").textContent = "Couldn’t load the game. Try starting again.";
  } finally {
    button.disabled = false;
  }
}

function drawBoard() {
  boardTiles.forEach((tile, index) => {
    const letter = round.paused === null ? round.board[index] : "";
    tile.src = tileArt(letter || "blank");
    tile.alt = letter;
  });
}

function drawEntries() {
  const entries = [...round.entries];
  const counters = [
    ["heavyweight", "Heavyweight", 5 - entries.filter(word => word.length >= 7).length],
    ["wordhogger", "Word Hogger", rules.hogger[round.tier] - entries.length]
  ];
  for (const [id, label, remaining] of counters) {
    const icon = document.createElement("img");
    icon.src = badgeArt(`${id}_${remaining > 0 ? "off" : "on"}`);
    icon.alt = label;
    $(id).replaceChildren(icon, remaining > 0 ? String(remaining) : "");
  }
  $("entered").replaceChildren(...entries.reverse().map(word => {
    const entry = document.createElement("li");
    entry.textContent = word;
    return entry;
  }));
}

function updateControls() {
  const paused = round.paused !== null;
  $("paused").hidden = !paused;
  $("pause").textContent = paused ? "Resume" : "Pause";
  $("word").disabled = paused;
  $("submit").disabled = paused;
  $("rotate").disabled = paused;
}

function tick() {
  if (!round || round.paused !== null) return;
  const seconds = Math.max(0, Math.ceil((round.deadline - performance.now()) / 1000));
  $("timer").textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  if (seconds === 0) end();
}

function pause() {
  if (!round) return;
  if (round.paused === null) {
    const remaining = round.deadline - performance.now();
    if (remaining <= 0) return end();
    round.paused = remaining;
  } else {
    round.deadline = performance.now() + round.paused;
    round.paused = null;
  }
  drawBoard();
  updateControls();
  if (round.paused === null) $("word").focus();
  else $("pause").focus();
}

function rotateBoard() {
  if (!round || round.paused !== null) return;
  round.board = rotate(round.board);
  drawBoard();
  $("word").focus();
}

function displayWordList(container, words, found) {
  const content = document.createDocumentFragment();
  for (const [word, points] of words) {
    const detail = document.createElement("details");
    const title = document.createElement("summary");
    title.textContent = `${word}: ${points}`;
    if (found.has(word)) title.className = "found-word";
    const definition = document.createElement("p");
    definition.textContent = dictionary.words.get(word) || "Definition unavailable";
    detail.append(title, definition);
    content.append(detail);
  }
  container.replaceChildren(words.length ? content : "None");
}

function end() {
  if (!round) return;
  clearInterval(ticker);
  const result = finishRound(round, round.entries, dictionary, rules);
  const words = [...round.scores].sort(([a, ap], [b, bp]) => bp - ap || a.localeCompare(b));
  $("score").textContent = result.total.toLocaleString();
  $("found").textContent = `${result.found.size} of ${words.length} words found`;
  $("rank").textContent = result.rank;
  $("rank").style.color = rules.ranks.find(([, [rank]]) => rank === result.rank)?.[1][1] || "";
  $("summary").textContent = result.verdict;
  $("classification").textContent = round.name;
  $("badges").replaceChildren(...result.badges.map(name => {
    const icon = document.createElement("img");
    icon.src = badgeArt(badgeNames[name]);
    icon.alt = name;
    icon.title = name;
    return icon;
  }));
  displayWordList($("word-list"), words, result.found);
  round = null;
  $("game").hidden = true;
  $("results").hidden = false;
  $("result-title").focus();
}

$("start").addEventListener("click", start);
$("again").addEventListener("click", start);
$("rotate").addEventListener("click", rotateBoard);
$("pause").addEventListener("click", pause);
$("finish").addEventListener("click", () => {
  if (window.confirm("Finish early?")) end();
});
$("new").addEventListener("click", () => {
  if (window.confirm("Start a new game? This will lose current progress.")) start();
});
$("menu").addEventListener("click", () => {
  $("results").hidden = true;
  $("setup").hidden = false;
  $("start").focus();
});
$("guess").addEventListener("submit", event => {
  event.preventDefault();
  if (!round || round.paused !== null) return;
  if (performance.now() >= round.deadline) return end();
  const word = $("word").value.trim().toUpperCase();
  $("word").value = "";
  if (!/^[A-Z]{3,16}$/.test(word)) {
    $("feedback").textContent = "Enter 3 to 16 letters.";
  } else if (round.entries.has(word)) {
    $("feedback").textContent = `${word} is already entered.`;
  } else {
    round.entries.add(word);
    $("feedback").textContent = `${word} entered.`;
    drawEntries();
  }
  $("word").focus();
});
document.addEventListener("keydown", event => {
  if (!round || event.repeat || event.isComposing) return;
  if (event.key === "Escape") {
    event.preventDefault();
    pause();
  } else if (event.code === "Space" && !event.target.closest("button")) {
    event.preventDefault();
    rotateBoard();
  }
});
