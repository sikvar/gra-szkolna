
function html(id) {
  return document.getElementById(id);
}

async function api(method, path, { body, headers = {} } = {}) {
  const res = await fetch(`${backend_url}${path}`, {
    method,
    headers:
      body === undefined
        ? headers
        : { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const error = new Error((await res.text()) || `Błąd ${res.status}`);
    error.status = res.status;
    throw error;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

let myName = null;
let tank = null;

async function loadMe() {
  const response = await fetch(`${backend_url}api/auth/me`, {
    headers: { Authorization: `Bearer ${localStorage.getItem("jwt")}` },
  });
  if (!response.ok) {
    html("username").innerText = "Nie zalogowano";
    return;
  }
  const { username } = await response.json();
  myName = username;
  html("username").innerText = username;
  await fetchQuestion();
  await fetchHistory();
}

joinFromUrl();

async function join(username) {
  const res = await fetch(`${backend_url}api/auth/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username }),
  });
  if (!res.ok) throw new Error(await res.text()); // 404 when the team doesn't exist
  const { token, expiresAt } = await res.json();
  localStorage.setItem("jwt", token);
}

function currentTokenId() {
  return new URLSearchParams(window.location.search).get("id");
}

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem("jwt")}` };
}

// Asks the backend for the token's question. Tokens without one are used right away.
async function fetchQuestion() {
  const tokenId = currentTokenId();
  if (!tokenId) return;

  const result = html("point-assignment-result");
  try {
    const { question } = await api("GET", `api/points/${tokenId}/question`, {
      headers: authHeaders(),
    });
    if (question) {
      html("question-text").innerText = question;
      html("question-container").hidden = false;
    } else {
      await useToken();
    }
  } catch (e) {
    result.innerText = errorMessage(e);
  }
}

async function submitQuestion(e) {
  e.preventDefault();
  await useToken(new FormData(e.target).get("answer"));
}

function errorMessage(e) {
  const messages = {
    401: "Zaloguj się, aby odebrać ten punkt",
    404: "Nieznany kod",
    409: "Twój zespół już wykorzystał ten kod",
  };
  return messages[e.status] ?? e.message;
}

// The backend checks the answer, so nothing secret lives here.
async function useToken(answer) {
  const tokenId = currentTokenId();
  const result = html("point-assignment-result");
  try {
    await api("POST", `api/points/${tokenId}/use`, {
      body: answer === undefined ? undefined : { answer },
      headers: authHeaders(),
    });
    result.innerText = "Punkt dodany!";
    html("question-container").hidden = true;
    // Remove ?id= so refreshing the page doesn't try to use the token again
    history.replaceState(null, "", window.location.pathname);
    await fetchHistory();
    await fetchRanking();
  } catch (e) {
    result.innerText = errorMessage(e);
  }
}

async function joinFromUrl() {
  const username = new URLSearchParams(window.location.search).get("username");
  if (username) {
    try {
      await join(username);
    } catch (err) {
      window.alert(err.message); // e.g. "Nie znaleziono zespołu." for a deleted team
    }
  }
  await loadMe();
}

async function fetchHistory() {
  const items = await api("GET", "api/points/history", {
    headers: { Authorization: `Bearer ${localStorage.getItem("jwt")}` },
  });
  const list = html("history-list");
  list.replaceChildren();
  items.forEach((item) => {
    const element = document.createElement("li");
    element.innerText =
      item.tokenDisplayName + " - " + new Date(item.usedAt).toLocaleString();
    list.appendChild(element);
  });
  // Every used token is worth one point
  html("total-points").innerText = items.length;
  // The tank shows the goal of the team's latest point
  const latest = items[items.length - 1];
  await showWater(latest && latest.goalId);
}

// Tank level of a goal; with no goal yet (or an unknown one) the tank is empty
async function showWater(goalId) {
  tank ??= createWaterTank(html("tank"));
  let level = 0;
  if (goalId) {
    try {
      const goal = await api("GET", `api/goals/${goalId}`);
      level = goal.maxPoints > 0 ? goal.points / goal.maxPoints : 0;
    } catch {
      // Keep the tank as it is if the goal can't be loaded
      return;
    }
  }
  tank.set(level);
}

function rankingRow(team, place) {
  const row = document.createElement("li");
  row.className = team.username === myName ? "me" : "";
  const spans = [
    ["place", place],
    ["name", team.username],
    ["score-value", team.score],
  ];
  spans.forEach(([cls, value]) => {
    const span = document.createElement("span");
    span.className = cls;
    span.innerText = value;
    row.appendChild(span);
  });
  return row;
}

function podiumItem(team, place) {
  const item = document.createElement("li");
  item.className = `pos-${Math.min(place, 3)}${team.username === myName ? " me" : ""}`;
  const name = document.createElement("span");
  name.className = "name";
  name.innerText = team.username;
  const score = document.createElement("span");
  score.className = "score-value";
  score.innerText = team.score;
  const block = document.createElement("div");
  block.className = "block";
  block.innerText = place;
  item.append(name, score, block);
  return item;
}

const rankingShown = 10;

async function fetchRanking() {
  const status = html("ranking-status");
  try {
    const teams = await api("GET", "api/auth/leaderboard");
    status.innerText = teams.length === 0 ? "Brak zespołów" : "";
    // Ties share a place
    let place = 0;
    const ranked = teams.map((team, index) => {
      if (index === 0 || teams[index - 1].score !== team.score) place = index + 1;
      return { team, place };
    });
    html("podium").replaceChildren(
      ...ranked.slice(0, 3).map(({ team, place }) => podiumItem(team, place)),
    );
    const rest = ranked.slice(3, rankingShown);
    // Always show the player's own team, even far down the list
    const mine = ranked.slice(rankingShown).find(({ team }) => team.username === myName);
    if (mine) rest.push(mine);
    html("ranking-list").replaceChildren(
      ...rest.map(({ team, place }) => rankingRow(team, place)),
    );
  } catch {
    // Keep the last ranking on screen if a refresh fails
  }
}

// Show an empty tank right away, even before anyone is logged in
tank ??= createWaterTank(html("tank"));
fetchRanking();
// The ranking and the water level change as other teams score
setInterval(() => {
  fetchRanking();
  if (myName) fetchHistory().catch(() => {});
}, 10000);
