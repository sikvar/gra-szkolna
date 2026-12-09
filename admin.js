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

// What the link leads to, printed above the code in the PDF
function qrCaption(kind) {
  if (kind === "goal") {
    const goal = goals.find((g) => g.id === goalId)?.displayName ?? "";
    return `Tablica wyników: ${goal}`;
  }
  if (kind === "token") {
    const point = tokens.find((t) => t.id === tokenId)?.displayName ?? "";
    return `Punkt: ${point}`;
  }
  return `Zespół: ${username}`;
}

// The PDF's built-in fonts have no Polish letters, so the caption goes in as an image
function textToPng(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 2000;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let size = 120;
  do {
    ctx.font = `bold ${size}px sans-serif`;
    size -= 4;
  } while (ctx.measureText(text).width > canvas.width && size > 20);
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  return canvas.toDataURL("image/png");
}

// An A4 page with the caption on top and the QR code in the middle
function downloadQrPdf(e, kind) {
  e.preventDefault();
  const link = html(`${kind}-display`).innerText;
  if (!link) return;
  const caption = qrCaption(kind);
  const pdf = new jspdf.jsPDF({ format: "a4" }); // 210 x 297 mm
  pdf.addImage(textToPng(caption), "PNG", 20, 30, 170, 17, undefined, "FAST");
  pdf.addImage(qrToPng(link, 10), "PNG", 30, 60, 150, 150, undefined, "FAST");
  pdf.save(`${caption.replace(/[\\/:*?"<>|]/g, "")}.pdf`);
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
  if (tokenId) {
    const site = new URL(user_page_url);
    site.searchParams.append("id", tokenId);
    showLink("token", site);
  }
}

// selectedId picks which token is active afterwards, otherwise the first one
async function populateTokens(selectedId) {
  tokens = await api("GET", `api/goals/${goalId}/points`, {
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
    list.appendChild(item);
    const option = document.createElement("option");
    option.value = token.id;
    option.innerText = token.displayName;
    select.appendChild(option);
  });
  select.value = tokenId;
  displayTokenUrl();
}

async function changeTokenQuestion() {
  if (!tokenId) return;
  const current = tokens.find((t) => t.id === tokenId)?.question ?? "";
  const question = window.prompt("Pytanie:", current);
  if (!question?.trim()) return;
  const answer = window.prompt("Odpowiedź:");
  if (!answer?.trim()) return;
  await saveTokenQuestion(question, answer);
}

async function deleteTokenQuestion() {
  if (!tokenId) return;
  if (!window.confirm("Usunąć pytanie? Punkt będzie można odebrać bez odpowiedzi.")) return;
  await saveTokenQuestion("", "");
}

// Empty question and answer remove the question
async function saveTokenQuestion(question, answer) {
  try {
    await api("PUT", `api/points/${tokenId}/question`, {
      body: { question, answer },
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
  const answer = button.form.elements.answer;
  const show = answer.type === "password";
  answer.type = show ? "text" : "password";
  button.innerText = show ? "Ukryj" : "Pokaż";
}

async function addTokenFromForm(e) {
  e.preventDefault();
  const form = new FormData(e.target);
  const displayName = form.get("name");
  const question = form.get("question") || null;
  const answer = form.get("answer") || null;
  try {
    const token = await api("POST", "api/points", {
      body: { displayName, goalId, question, answer },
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
