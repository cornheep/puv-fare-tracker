const form = document.getElementById("fare-form");
const routeSelect = document.getElementById("route-select");
const categorySelect = document.getElementById("category-select");
const resultPanel = document.getElementById("result-panel");
const emptyState = document.getElementById("fare-empty-state");
const resultRoute = document.getElementById("result-route");
const segmentsBody = document.getElementById("segments-body");
const breakdownBody = document.getElementById("breakdown-body");
const finalFare = document.getElementById("final-fare");
const resultNote = document.getElementById("result-note");
const rateNote = document.getElementById("rate-note");

function money(value) {
  return "\u20B1" + value.toFixed(2);
}

function setResultVisible(visible) {
  resultPanel.hidden = !visible;
  if (emptyState) {
    emptyState.hidden = visible;
  }
}

function fillSelect(select, placeholderText, items) {
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = placeholderText;
  select.appendChild(placeholder);
  for (const item of items) {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    select.appendChild(option);
  }
}

function addCells(row, values, classes = [], labels = []) {
  values.forEach((value, index) => {
    const cell = document.createElement("td");
    cell.textContent = value;
    cell.className = `align-middle ${classes[index] || ""}`.trim();
    if (labels[index]) {
      cell.dataset.label = labels[index];
    }
    row.appendChild(cell);
  });
}

function addBreakdownRow(label, value, emphasize = false) {
  const row = document.createElement("tr");
  row.className = emphasize ? "bg-surface-light/70" : "";
  addCells(row, [label, value], [
    "w-[65%] px-4 py-2.5 text-ink-muted",
    `px-4 py-2.5 text-right tabular-nums ${emphasize ? "font-bold text-ink" : "font-medium text-ink"}`,
  ]);
  breakdownBody.appendChild(row);
}

function showResult(data) {
  resultRoute.textContent = data.route_name + " • " + data.category;

  segmentsBody.replaceChildren();
  for (const segment of data.segments) {
    const row = document.createElement("tr");
    addCells(
      row,
      [segment.from, segment.to, `${segment.distance_km} km`],
      ["font-medium text-ink", "font-medium text-ink", "text-right tabular-nums text-ink-muted"],
      ["From", "To", "Distance (km)"]
    );
    segmentsBody.appendChild(row);
  }

  breakdownBody.replaceChildren();
  addBreakdownRow("Total route distance", data.total_distance_km + " km");
  addBreakdownRow(
    "Base fare (first " + data.included_distance_km + " km)",
    money(data.base_fare)
  );
  addBreakdownRow("Distance beyond included range", data.chargeable_distance_km + " km");
  addBreakdownRow(
    "Extra charge (" + data.chargeable_distance_km + " km × " + money(data.per_km_rate) + ")",
    money(data.extra_charge)
  );
  addBreakdownRow("Fare before discount", money(data.raw_fare), true);
  addBreakdownRow(
    "Discount (" + data.discount_percent + "%)",
    "-" + money(data.discount_amount)
  );

  finalFare.textContent = money(data.final_fare);
  resultNote.textContent = data.note;
  setResultVisible(true);
  showMessage("Fare estimate calculated.");
}

async function loadOptions() {
  const [routesResult, categoriesResult] = await Promise.all([
    apiRequest("/api/routes"),
    apiRequest("/api/fare/categories"),
  ]);

  if (!routesResult.success) {
    showMessage(routesResult.error, true);
  } else {
    fillSelect(
      routeSelect,
      "Select a route",
      routesResult.data.map((route) => ({ value: route.id, label: route.name }))
    );
    if (routesResult.data.length === 0) {
      showMessage("There are no routes yet. Create a route first.", true);
    }
  }

  if (!categoriesResult.success) {
    showMessage(categoriesResult.error, true);
  } else {
    fillSelect(
      categorySelect,
      "Select a passenger category",
      categoriesResult.data.categories.map((category) => ({
        value: category.key,
        label: category.label + " (" + category.discount_percent + "% discount)",
      }))
    );
    rateNote.textContent = categoriesResult.data.note;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

  if (routeSelect.value === "" || categorySelect.value === "") {
    setResultVisible(false);
    showMessage("Select a route and a passenger category.", true, [
      ...(routeSelect.value === "" ? [routeSelect] : []),
      ...(categorySelect.value === "" ? [categorySelect] : []),
    ]);
    return;
  }

  const result = await apiRequest("/api/fare/calculate", "POST", {
    route_id: Number(routeSelect.value),
    category: categorySelect.value,
  });

  if (!result.success) {
    setResultVisible(false);
    showMessage(result.error, true);
    return;
  }
  showResult(result.data);
});

window.addEventListener("history:applied", async (event) => {
  if (event.detail.affected.includes("fare")) {
    setResultVisible(false);
    await document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    form.requestSubmit();
  }
});

loadOptions();
  }
});

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    form.requestSubmit();
  }
});

loadOptions();