import { analyzeBoard, finishRound, randomBoard, readDictionary, rotate } from "./engine.mjs";

const $ = id => document.getElementById(id);
const boardTiles = Array.from({ length: 16 }, () => {
  const tile = document.createElement("span");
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
    round = {
      ...analysis, board, entries: new Set(),
      deadline: performance.now() + analysis.seconds * 1000,
      paused: null
    };
    $("setup").hidden = true;
    $("results").hidden = true;
    $("game").hidden = false;
    $("classification").textContent = round.name;
    $("board").style.setProperty("--tier-color", rules.colors[round.tier]);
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
    tile.textContent = round.paused === null ? round.board[index] : "";
  });
}

function drawEntries() {
  $("entry-count").textContent = round.entries.size;
  $("entered").replaceChildren(...[...round.entries].reverse().map(word => {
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
  $("timer").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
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

function displayWordList(container, words) {
  const content = document.createDocumentFragment();
  for (const [word, points] of words) {
    const detail = document.createElement("details");
    const title = document.createElement("summary");
    const value = document.createElement("span");
    value.textContent = points;
    value.className = "word-points";
    title.append(word, value);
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
  $("found").textContent = `${result.found.size} / ${words.length}`;
  $("rank").textContent = result.rank;
  $("summary").textContent = `${round.name} ${result.verdict}`;
  $("badges").textContent = result.badges.join(" · ");
  displayWordList($("valid"), words.filter(([word]) => result.found.has(word)));
  displayWordList($("missed"), words.filter(([word]) => !result.found.has(word)));
  round = null;
  $("game").hidden = true;
  $("results").hidden = false;
  $("result-title").focus();
}

$("start").addEventListener("click", start);
$("again").addEventListener("click", start);
$("rotate").addEventListener("click", rotateBoard);
$("pause").addEventListener("click", pause);
$("finish").addEventListener("click", end);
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
