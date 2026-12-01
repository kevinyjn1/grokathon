let routes = [];
let rideId = null;
let poll = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function selected(name) {
  const chip = document.querySelector(`[data-choice="${name}"] .chip.is-on`);
  return chip ? chip.dataset.value : "";
}

function route() {
  return routes.find((item) => item.id === selected("destination"));
}

function money(cents) {
  return `$${cents}`;
}

function showRoute() {
  const item = route();
  const sentence = document.getElementById("sentence");
  const prices = document.getElementById("prices");
  const spare = document.getElementById("spare-line");
  if (!item) {
    sentence.textContent = "Pick a drop-off.";
    return;
  }
  const via = item.stops.slice(1, -1).join(", ") || item.label;
  sentence.textContent = `The long way to ${item.label} leaves Ross and goes by ${via}. ${item.scenicMinutes} minutes, ${item.scenicExtraMinutes} more than the direct drive.`;
  prices.textContent = `Direct ${item.directMinutes} min ${money(item.directPrice)}. Long way ${item.scenicMinutes} min ${money(item.scenicPrice)}.`;
  const have = Number(selected("spare"));
  const fits = have >= item.scenicExtraMinutes;
  spare.textContent = fits
    ? `You have ${have} spare minutes. The long way needs ${item.scenicExtraMinutes}, so it fits.`
    : `You have ${have} spare minutes. The long way needs ${item.scenicExtraMinutes}, so it does not fit.`;
}

function bindChips() {
  document.querySelectorAll(".choices").forEach((group) => {
    group.addEventListener("click", (event) => {
      const chip = event.target.closest(".chip");
      if (!chip || !group.contains(chip)) return;
      group.querySelectorAll(".chip").forEach((item) => {
        item.classList.remove("is-on");
        item.setAttribute("aria-pressed", "false");
      });
      chip.classList.add("is-on");
      chip.setAttribute("aria-pressed", "true");
      if (group.dataset.choice === "mood") {
        document.getElementById("mood-line").textContent = `Feeling ${chip.dataset.value}`;
      }
      if (group.dataset.choice === "talk") {
        document.getElementById("talk-line").textContent = `Talk: ${chip.dataset.value}`;
      }
      showRoute();
    });
  });
}

function fillDestinations() {
  const group = document.getElementById("destinations");
  routes.forEach((item) => {
    const chip = el("button", "chip", item.label);
    chip.type = "button";
    chip.dataset.value = item.id;
    chip.setAttribute("aria-pressed", "false");
    if (item.id === "duderstadt") {
      chip.classList.add("is-on");
      chip.setAttribute("aria-pressed", "true");
    }
    group.append(chip);
  });
  showRoute();
}

function clock() {
  document.getElementById("clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function follow(ride) {
  const panel = document.getElementById("follow");
  panel.replaceChildren();
  panel.append(el("p", "step", ride.step));
  panel.append(el("p", "seconds", `${ride.seconds} seconds on this step`));
  const track = el("div", "track");
  const bar = el("div", "bar");
  bar.style.width = ride.timedOut ? "100%" : `${Math.min(100, (ride.seconds / 45) * 100)}%`;
  track.append(bar);
  panel.append(track);
  if (ride.riderLine) panel.append(el("p", "why", ride.riderLine));
  if (ride.price != null) panel.append(el("p", "charged", `Charged ${money(ride.price)}`));
  if (ride.driverName) panel.append(el("p", "driver", `${ride.driverName} picks you up at ${ride.pickupTime}`));
  if (ride.error) panel.append(el("p", "problem", ride.error));
  if (ride.canRetry && ride.status === "booking") {
    const button = el("button", "act", "Retry");
    button.type = "button";
    button.addEventListener("click", retry);
    panel.append(button);
  }
  panel.hidden = false;
}

async function retry() {
  const response = await fetch(`/api/rides/${rideId}/retry`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (response.ok) follow(await response.json());
}

async function tick() {
  if (!rideId) return;
  const response = await fetch(`/api/rides/${rideId}`);
  if (response.ok) follow(await response.json());
}

document.getElementById("note").addEventListener("input", (event) => {
  document.getElementById("note-line").textContent = `Note, ${event.target.value.length} characters`;
});

document.getElementById("book-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.target.querySelector(".act");
  button.disabled = true;
  const response = await fetch("/api/rides", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mood: selected("mood"),
      destinationId: selected("destination"),
      spareMinutes: Number(selected("spare")),
      talk: selected("talk"),
      note: document.getElementById("note").value,
    }),
  });
  const body = await response.json();
  button.disabled = false;
  if (!response.ok) {
    document.getElementById("form-error").textContent = body.error || "Could not book";
    return;
  }
  rideId = body.id;
  document.getElementById("book-form").hidden = true;
  follow(body);
  poll = setInterval(tick, 1000);
});

bindChips();
clock();
setInterval(clock, 10000);
fetch("/api/catalog").then((response) => response.json()).then((body) => {
  routes = body.routes;
  fillDestinations();
});
