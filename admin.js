const user_page_url = new URL("player.html", window.location.href).href;
const shared_page_url = new URL("leaderboard.html", window.location.href).href;
let goals = [];
let users = [];
let goalId;
let tokenId;
let tokens = [];
let username;

// Polish letters in links, e.g. in team names, need UTF-8
qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];

// Shows a link as text and as a QR code; an empty url clears both
function showLink(kind, url) {
  const text = url ? url.toString() : "";
  html(`${kind}-display`).innerText = text;
  html(`${kind}-qr-figure`).hidden = !text;
  if (!text) return;
  const png = qrToPng(text);
  html(`${kind}-qr`).src = png;
}

// A small caption for under a code: the name, and optionally a smaller second line
function labelToPng(title, sub = "") {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fit = (text, weight, start) => {
    let size = start;
    do {
      ctx.font = `${weight} ${size}px sans-serif`;
      size -= 4;
    } while (ctx.measureText(text).width > canvas.width - 20 && size > 20);
  };
  fit(title, "bold", sub ? 90 : 110);
  ctx.fillText(title, canvas.width / 2, sub ? 65 : 100);
  if (sub) {
    fit(sub, "normal", 64);
    ctx.fillStyle = "#555";
    ctx.fillText(sub, canvas.width / 2, 150);
  }
  return canvas.toDataURL("image/png");
}

// Print sheet: A4 pages of small QR codes, each with its description underneath
function saveQrSheet(items, filename) {
  const pdf = new jspdf.jsPDF({ format: "a4" }); // 210 x 297 mm
  const cols = 4;
  const rows = 5;
  const cellW = 47.5;
  const cellH = 55;
  const marginX = 10;
  const marginY = 11;
  items.forEach((item, i) => {
    const slot = i % (cols * rows);
    if (i > 0 && slot === 0) pdf.addPage();
    const x = marginX + (slot % cols) * cellW;
    const y = marginY + Math.floor(slot / cols) * cellH;
    pdf.setDrawColor(190);
    pdf.setLineDashPattern([1, 1], 0);
    pdf.rect(x, y, cellW, cellH); // cutting guide
    pdf.addImage(qrToPng(item.url, 8), "PNG", x + 3.75, y + 2, 40, 40, undefined, "FAST");
    pdf.addImage(labelToPng(item.title, item.sub), "PNG", x + 1.25, y + 43, 45, 10, undefined, "FAST");
  });
  pdf.save(`${filename}.pdf`);
}

function pageUrl(base, key, value) {
  const site = new URL(base);
  site.searchParams.append(key, value);
  return site.toString();
}

// One sheet with every code of this kind: all the goal boards, all the teams
// or all the points of all the goals
async function downloadQrPdf(e, kind) {
  e.preventDefault();
  try {
    if (kind === "goal") {
      saveQrSheet(
        goals.map((g) => ({
          title: g.displayName,
          sub: "Tablica wyników",
          url: pageUrl(shared_page_url, "id", g.id),
        })),
        "Tablice wyników",
      );
    } else if (kind === "user") {
      saveQrSheet(
        users.map((u) => ({
          title: u.username,
          sub: "Zespół",
          url: pageUrl(user_page_url, "username", u.username),
        })),
        "Zespoły",
      );
    } else {
      const items = [];
      for (const goal of goals) {
        const points = await api("GET", `api/goals/${goal.id}/points`);
        points.forEach((t) =>
          items.push({
            title: t.displayName,
            sub: goal.displayName,
            url: pageUrl(user_page_url, "id", t.id),
          }),
        );
      }
      saveQrSheet(items, "Punkty");
    }
  } catch (err) {
    window.alert(err.message);
  }
}

// Renders the QR code to a canvas and returns it as a PNG data URL
function qrToPng(text, scale = 6, margin = 4) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const size = (count + margin * 2) * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#000";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect((col + margin) * scale, (row + margin) * scale, scale, scale);
      }
    }
  }
  return canvas.toDataURL("image/png");
}

function html(id) {
  return document.getElementById(id);
}

// The admin's JWT from the login panel. Team tokens are never used here.
async function adminHeader() {
  return { Authorization: `Bearer ${localStorage.getItem("admin-jwt")}` };
}

function showLogin() {
  html("admin-title").hidden = true;
  html("admin-section").hidden = true;
  html("admin-bar").hidden = true;
  html("login-section").hidden = false;
}

async function logIn(e) {
  e.preventDefault();
  const form = new FormData(e.target);
  const res = await fetch(`${backend_url}api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: form.get("username"),
      password: form.get("password"),
    }),
  });
  if (!res.ok) {
    window.alert((await res.text()) || "Nieprawidłowy login lub hasło.");
    return;
  }
  const { token } = await res.json();
  localStorage.setItem("admin-jwt", token);
  e.target.reset();
  await startAdminPanel();
}

function logOut() {
  localStorage.removeItem("admin-jwt");
  goals = [];
  users = [];
  showLogin();
}

// Shows the panel for the logged-in admin and loads their goals and teams
async function startAdminPanel() {
  // Stay on the login form until the token is confirmed
  let me;
  try {
    me = await api("GET", "api/admin/me", { headers: await adminHeader() });
  } catch {
    showLogin();
    return;
  }
  html("login-section").hidden = true;
  html("admin-title").hidden = false;
  html("admin-section").hidden = false;
  html("admin-bar").hidden = false;
  html("admin-name").innerText = me.username;
  await populateGoals();
  await populateUsers();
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
    // The admin token expired or is invalid
    if (res.status === 401) {
      localStorage.removeItem("admin-jwt");
      showLogin();
    }
    const error = new Error((await res.text()) || `Błąd ${res.status}`);
    error.status = res.status;
    throw error;
  }
  // Some endpoints answer with an empty body (204, or 200 from creating a user)
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

if (localStorage.getItem("admin-jwt")) {
  startAdminPanel();
} else {
  showLogin();
}

// selectedId picks which goal is active afterwards, otherwise the first one
async function populateGoals(selectedId) {
  goals = await api("GET", "api/goals", { headers: await adminHeader() });
  const select = html("goal-select");
  select.replaceChildren();
  html("token-section").hidden = !goals[0];
  if (goals[0]) {
    goalId = goals.some((g) => g.id === selectedId) ? selectedId : goals[0].id;
    goals.forEach((goal) => {
      const option = document.createElement("option");
      option.value = goal.id;
      option.innerText = goal.displayName;
      select.appendChild(option);
    });
    select.value = goalId;
    displayGoalPoints();
    await populateTokens();
  } else {
    goalId = undefined;
    tokenId = undefined;
    html("goal-points").innerText = "";
    html("goal-max-points").innerText = "";
    html("goal-triggers-pump").checked = false;
    showLink("goal", "");
    html("token-list").replaceChildren();
    html("token-select").replaceChildren();
    showLink("token", "");
    tokens = [];
    html("token-question-row").hidden = true;
    html("token-hint-row").hidden = true;
    html("token-answers-row").hidden = true;
  }
}

async function deleteGoal() {
  if (!goalId) return;
  const answer = window.prompt(
    'Wyzwanie i wszystkie jego tokeny zostaną usunięte. Wpisz "usuń", aby kontynuować.',
  );
  if (answer !== "usuń") return;
  try {
    await api("DELETE", `api/goals/${goalId}`, {
      headers: await adminHeader(),
    });
    await populateGoals();
  } catch (error) {
    window.alert(error.message);
  }
}

async function switchGoal(e) {
  goalId = e.target.value;
  displayGoalPoints();
  await populateTokens();
}

async function changeGoalMaxPoints() {
  const goal = goals.find((g) => g.id === goalId);
  if (!goal) return;
  const value = window.prompt("Maksymalna liczba punktów:", goal.maxPoints);
  if (value === null) return;
  const maxPoints = Number(value);
  if (!Number.isInteger(maxPoints) || maxPoints <= 0) {
    window.alert("Podaj liczbę całkowitą większą od zera.");
    return;
  }
  try {
    const updated = await api("PUT", `api/goals/${goalId}/max-points`, {
      body: { maxPoints },
      headers: await adminHeader(),
    });
    goals = goals.map((g) => (g.id === updated.id ? updated : g));
    displayGoalPoints();
  } catch (error) {
    window.alert(error.message);
  }
}

async function setGoalTriggersPump(e) {
  if (!goalId) return;
  const triggersPump = e.target.checked;
  try {
    const goal = await api("PUT", `api/goals/${goalId}/pump`, {
      body: { triggersPump },
      headers: await adminHeader(),
    });
    goals = goals.map((g) => (g.id === goal.id ? goal : g));
  } catch (error) {
    e.target.checked = !triggersPump;
    window.alert(error.message);
  }
}

function displayGoalPoints() {
  const goal = goals.find((g) => g.id === goalId);
  html("goal-points").innerText = goal ? goal.points : "";
  html("goal-max-points").innerText = goal ? goal.maxPoints : "";
  html("goal-triggers-pump").checked = goal ? goal.triggersPump : false;
  displayGoalUrl();
}

function displayGoalUrl() {
  if (goalId) {
    const site = new URL(shared_page_url);
    site.searchParams.append("id", goalId);
    showLink("goal", site);
  }
}

function switchToken(e) {
  tokenId = e.target.value;
  displayTokenUrl();
}

function displayTokenUrl() {
  // The selected token's question, if it has one
  const question = tokens.find((t) => t.id === tokenId)?.question;
  html("token-question").innerText = question ?? "";
  html("token-question-row").hidden = !question;
  html("token-question-button").innerText = question ? "Zmień pytanie" : "Dodaj pytanie";
  html("token-question-delete").hidden = !question;
  const answers = tokens.find((t) => t.id === tokenId)?.answers ?? [];
  html("token-answers").innerText = answers.join(" / ");
  html("token-answers-row").hidden = answers.length === 0;
  const hint = tokens.find((t) => t.id === tokenId)?.hint;
  html("token-hint").innerText = hint ?? "";
  html("token-hint-row").hidden = !hint;
  html("token-hint-button").innerText = hint ? "Zmień podpowiedź" : "Dodaj podpowiedź";
  if (tokenId) {
    const site = new URL(user_page_url);
    site.searchParams.append("id", tokenId);
    showLink("token", site);
  }
}

// selectedId picks which token is active afterwards, otherwise the first one
async function populateTokens(selectedId) {
  tokens = await api("GET", `api/points/goal/${goalId}`, {
    headers: await adminHeader(),
  });
  if (tokens[0]) {
    tokenId = tokens.some((t) => t.id === selectedId) ? selectedId : tokens[0].id;
  } else {
    // Otherwise the previous goal's token link would stay on screen
    tokenId = undefined;
    showLink("token", "");
  }
  const list = html("token-list");
  list.replaceChildren();
  const select = html("token-select");
  select.replaceChildren();
  tokens.forEach((token) => {
    const item = document.createElement("li");
    item.innerText = token.question
      ? `${token.displayName} (${token.question})`
      : token.displayName;
    if (token.hint) item.innerText += ` – podpowiedź: ${token.hint}`;
    list.appendChild(item);
    const option = document.createElement("option");
    option.value = token.id;
    option.innerText = token.displayName;
    select.appendChild(option);
  });
  select.value = tokenId;
  displayTokenUrl();
}

// An empty hint removes it
async function changeTokenHint() {
  if (!tokenId) return;
  const current = tokens.find((t) => t.id === tokenId)?.hint ?? "";
  const hint = window.prompt("Podpowiedź (pusta usuwa):", current);
  if (hint === null) return;
  try {
    await api("PUT", `api/points/${tokenId}/hint`, {
      body: { hint },
      headers: await adminHeader(),
    });
    await populateTokens(tokenId);
  } catch (error) {
    window.alert(error.message);
  }
}

// Rows of answer inputs: the first is the main answer, the others are alternatives
function setAnswers(container, values) {
  container.replaceChildren();
  (values.length ? values : [""]).forEach((value) => addAnswerRow(container, value));
}

function addAnswerRow(container, value = "", focus = false) {
  const first = container.children.length === 0;
  const row = document.createElement("div");
  row.className = "answer-row";
  const input = document.createElement("input");
  input.name = "answer";
  input.type = container.dataset.hidden === "1" ? "password" : "text";
  input.value = value;
  input.required = first;
  input.autocomplete = "off";
  input.placeholder = first ? "Poprawna odpowiedź" : "Alternatywna odpowiedź";
  row.appendChild(input);
  if (!first) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.innerText = "×";
    remove.title = "Usuń odpowiedź";
    remove.onclick = () => row.remove();
    row.appendChild(remove);
  }
  container.appendChild(row);
  if (focus) input.focus();
}

function readAnswers(container) {
  return [...container.querySelectorAll("input")].map((i) => i.value.trim()).filter(Boolean);
}

function changeTokenQuestion() {
  if (!tokenId) return;
  const token = tokens.find((t) => t.id === tokenId);
  html("dialog-question").value = token?.question ?? "";
  html("dialog-answers").dataset.hidden = "0";
  setAnswers(html("dialog-answers"), token?.answers ?? []);
  html("question-dialog").showModal();
}

async function saveQuestionDialog(e) {
  e.preventDefault();
  const answers = readAnswers(html("dialog-answers"));
  if (answers.length === 0) return;
  html("question-dialog").close();
  await saveTokenQuestion(html("dialog-question").value, answers);
}

async function deleteTokenQuestion() {
  if (!tokenId) return;
  if (!window.confirm("Usunąć pytanie? Punkt będzie można odebrać bez odpowiedzi.")) return;
  await saveTokenQuestion("", []);
}

// Empty question and answer remove the question
async function saveTokenQuestion(question, answers) {
  try {
    await api("PUT", `api/points/${tokenId}/question`, {
      body: { question, answers },
      headers: await adminHeader(),
    });
    await populateTokens(tokenId);
  } catch (error) {
    window.alert(error.message);
  }
}

async function deleteToken() {
  if (!tokenId) return;
  const answer = window.prompt(
    'Token zostanie usunięty. Każdy zespół, który go użył, straci punkt, a wyzwanie straci tyle punktów, ile razy go użyto. Wpisz "usuń", aby kontynuować.',
  );
  if (answer !== "usuń") return;
  try {
    await api("DELETE", `api/points/${tokenId}`, {
      headers: await adminHeader(),
    });
    tokenId = undefined;
    showLink("token", "");
    await populateTokens();
    // A used token's point was taken back, so refresh the counters
    goals = await api("GET", "api/goals", { headers: await adminHeader() });
    displayGoalPoints();
    await populateUsers(username);
  } catch (error) {
    window.alert(error.message);
  }
}

async function deleteAllTokenUses() {
  const answer = window.prompt(
    'Tokeny Twoich wyzwań zostaną ponownie do wykorzystania, a zespoły stracą punkty zdobyte w tych wyzwaniach. Wpisz "usuń", aby kontynuować.',
  );
  if (answer !== "usuń") return;
  try {
    await api("DELETE", "api/points/uses", {
      headers: await adminHeader(),
    });
    // The goals and teams lost their points, so refresh the counters
    goals = await api("GET", "api/goals", { headers: await adminHeader() });
    displayGoalPoints();
    await populateUsers(username);
  } catch (error) {
    window.alert(error.message);
  }
}

async function addGoalFromForm(e) {
  e.preventDefault();
  const form = new FormData(e.target);
  const name = form.get("name");
  const maxPoints = Number(form.get("maxPoints"));
  const triggersPump = form.get("triggersPump") === "on";
  try {
    const goal = await api("POST", "api/goals", {
      body: { displayName: name, maxPoints, triggersPump },
      headers: await adminHeader(),
    });
    await populateGoals(goal.id);
  } catch (error) {
    window.alert(error.message);
  }
}

function toggleQuestionFields(checkbox) {
  const fields = checkbox.form.elements.questionFields;
  fields.hidden = fields.disabled = !checkbox.checked;
}

function toggleAnswerVisibility(button) {
  const container = button.parentElement.querySelector(".answers");
  const show = container.dataset.hidden === "1";
  container.dataset.hidden = show ? "0" : "1";
  container.querySelectorAll("input").forEach((i) => (i.type = show ? "text" : "password"));
  button.innerText = show ? "Ukryj" : "Pokaż";
}

async function addTokenFromForm(e) {
  e.preventDefault();
  const form = new FormData(e.target);
  const displayName = form.get("name");
  const question = form.get("question") || null;
  const answers = question ? readAnswers(html("new-answers")) : [];
  const hint = form.get("hint") || null;
  try {
    const token = await api("POST", "api/points", {
      body: { displayName, goalId, question, answers, hint },
      headers: await adminHeader(),
    });
    await populateTokens(token.id);
  } catch (error) {
    window.alert(error.message);
  }
}

// selectedName picks which team is active afterwards, otherwise the first one
async function populateUsers(selectedName) {
  users = await api("POST", "api/auth/users", {
    headers: await adminHeader(),
  });
  username = users.some((u) => u.username === selectedName)
    ? selectedName
    : users[0]?.username;
  const select = html("user-select");
  select.replaceChildren();
  users.forEach((user) => {
    const option = document.createElement("option");
    option.value = user.username;
    option.innerText = user.username;
    select.appendChild(option);
  });
  select.value = username;
  displayUserScore();
  displayUserUrl();
}

function switchUser(e) {
  username = e.target.value;
  displayUserScore();
  displayUserUrl();
}

function displayUserScore() {
  const user = users.find((u) => u.username === username);
  html("user-score").innerText = user ? user.score : "";
}

function displayUserUrl() {
  if (username) {
    const site = new URL(user_page_url);
    site.searchParams.append("username", username);
    showLink("user", site);
  } else {
    showLink("user", "");
  }
}

async function deleteUser() {
  const user = users.find((u) => u.username === username);
  if (!user) return;
  const answer = window.prompt(
    `Zespół "${user.username}" i wszystkie jego punkty zostaną usunięte. Wpisz "usuń", aby kontynuować.`,
  );
  if (answer !== "usuń") return;
  try {
    await api("DELETE", `api/auth/users/${user.id}`, {
      headers: await adminHeader(),
    });
    await populateUsers();
    // The goals lost the team's points, so refresh the goal counter too
    goals = await api("GET", "api/goals", { headers: await adminHeader() });
    displayGoalPoints();
  } catch (error) {
    window.alert(error.message);
  }
}

async function addUserFromForm(e) {
  e.preventDefault();
  const name = new FormData(e.target).get("name");
  try {
    await api("POST", `api/auth/create?name=${encodeURIComponent(name)}`, {
      headers: await adminHeader(),
    });
    await populateUsers(name);
  } catch (error) {
    window.alert(error.message);
  }
}

async function addAdminFromForm(e) {
  e.preventDefault();
  const form = new FormData(e.target);
  const username = form.get("username");
  try {
    await api("POST", "api/admin/create", {
      body: { username, password: form.get("password") },
      headers: await adminHeader(),
    });
    e.target.reset();
    window.alert(`Dodano administratora: ${username}`);
  } catch (error) {
    window.alert(error.message);
  }
}

setAnswers(html("new-answers"), []);
