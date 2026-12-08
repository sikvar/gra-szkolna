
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

async function loadMe() {
  const response = await fetch(`${backend_url}api/auth/me`, {
    headers: { Authorization: `Bearer ${localStorage.getItem("jwt")}` },
  });
  if (!response.ok) {
    html("username").innerText = "Nie zalogowano";
    return;
  }
  const { username } = await response.json();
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
}
