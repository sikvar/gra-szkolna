// backend_url comes from config.js, which loads first
// How many teams fit on a big screen without scrolling
const shownTeams = 10;
const refreshMs = 5000;

async function displayLeaderboard() {
  const status = document.getElementById("status");
  const table = document.getElementById("leaderboard");
  const tbody = table.querySelector("tbody");

  try {
    const res = await fetch(`${backend_url}api/auth/leaderboard`);
    if (!res.ok) {
      status.innerText = `Błąd ${res.status}`;
      return;
    }
    // Teams without points don't appear yet
    const teams = (await res.json()).filter((team) => team.score > 0);
    status.innerText = teams.length === 0 ? "Brak zespołów z punktami" : "";
    table.hidden = teams.length === 0;

    // Ties share a place: the next team after a tie gets its position, not the next number
    let place = 0;
    const rows = teams.map((team, index) => {
      if (index === 0 || teams[index - 1].score !== team.score) place = index + 1;
      const row = document.createElement("tr");
      if (place <= 3) row.className = `place-${place}`;
      [place, team.username, team.score].forEach((value) => {
        const cell = document.createElement("td");
        cell.innerText = value;
        row.appendChild(cell);
      });
      return row;
    });
    tbody.replaceChildren(...rows.slice(0, shownTeams));
  } catch {
    // Keep the last ranking on screen if a refresh fails
    if (table.hidden) status.innerText = "Nie udało się pobrać rankingu";
  }
}

displayLeaderboard();
setInterval(displayLeaderboard, refreshMs);
