function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

async function tick() {
  const response = await fetch("/api/rides");
  if (!response.ok) return;
  const body = await response.json();
  const ride = body.rides[0];
  const panel = document.getElementById("timeline");
  panel.replaceChildren(el("h2", "", "Ride"));
  if (!ride) {
    panel.append(el("p", "live", "No ride yet."));
    return;
  }
  panel.append(el("p", "step", `${ride.step} · ${ride.seconds}s`));
  ride.events.forEach((event) => {
    const row = el("div", "event");
    row.append(el("strong", "", event.name));
    const detail = [event.time, `${event.seconds}s`, event.detail].filter(Boolean).join(" · ");
    row.append(el("span", "", detail));
    panel.append(row);
  });
}

tick();
setInterval(tick, 1000);
