
async function displayGoalPoints() {
  const goalId = new URLSearchParams(window.location.search).get("id");
  const number = document.getElementById("number");
  if (!goalId) {
    number.innerText = "Brak ?id= w adresie";
    return;
  }

  try {
    const res = await fetch(`${backend_url}api/goals/${goalId}`);
    if (!res.ok) {
      number.innerText =
        res.status === 404 ? "Nie ma takiego wyzwania" : `Błąd ${res.status}`;
      return;
    }
    const goal = await res.json();
    number.innerText = goal.points;
    // The water rises with the points, up to a full tank
    const level = goal.maxPoints > 0 ? Math.min(goal.points / goal.maxPoints, 1) : 0;
    document.getElementById("water").style.height = `${level * 100}%`;
    try {
      localStorage.setItem(waterKey(goalId), level);
    } catch {
      // Storage can be blocked; the water then just starts from empty
    }
  } catch {
    // Keep the last number on screen if a refresh fails
  }
}

function waterKey(goalId) {
  return `water-${goalId}`;
}

// After a reload the water starts where it was, so it only rises by what was added since
function restoreWater() {
  const goalId = new URLSearchParams(window.location.search).get("id");
  let level = null;
  try {
    level = localStorage.getItem(waterKey(goalId));
  } catch {
    return;
  }
  if (level === null) return;
  const water = document.getElementById("water");
  water.style.transition = "none";
  water.style.height = `${Number(level) * 100}%`;
  water.offsetHeight; // apply the height before turning the animation back on
  water.style.transition = "";
}

restoreWater();
displayGoalPoints();
// The board stays open on a screen, so keep it up to date
setInterval(displayGoalPoints, 5000);
