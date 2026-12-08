const form = document.getElementById("fare-form");
const routeSelect = document.getElementById("route-select");
const categorySelect = document.getElementById("category-select");
const resultPanel = document.getElementById("result-panel");
const resultRoute = document.getElementById("result-route");
const segmentsBody = document.getElementById("segments-body");
const breakdownBody = document.getElementById("breakdown-body");
const finalFare = document.getElementById("final-fare");
const resultNote = document.getElementById("result-note");
const rateNote = document.getElementById("rate-note");

function money(value) {
  return "\u20B1" + value.toFixed(2);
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

function addCells(row, values) {
  for (const value of values) {
    const cell = document.createElement("td");
    cell.textContent = value;
    cell.className = "align-top";
    row.appendChild(cell);
  }
}

function addBreakdownRow(label, value) {
  const row = document.createElement("tr");
  addCells(row, [label, value]);
  row.firstElementChild.classList.add("w-[60%]");
  breakdownBody.appendChild(row);
}

function showResult(data) {
  resultRoute.textContent = "Route: " + data.route_name + " | Passenger: " + data.category;

  segmentsBody.replaceChildren();
  for (const segment of data.segments) {
    const row = document.createElement("tr");
    addCells(row, [segment.from, segment.to, segment.distance_km]);
    segmentsBody.appendChild(row);
  }

  breakdownBody.replaceChildren();
  addBreakdownRow("Total route distance", data.total_distance_km + " km");
  addBreakdownRow(
    "Base fare (covers the first " + data.included_distance_km + " km)",
    money(data.base_fare)
  );
  addBreakdownRow("Distance beyond the included distance", data.chargeable_distance_km + " km");
  addBreakdownRow(
    "Extra charge (" + data.chargeable_distance_km + " km x " + money(data.per_km_rate) + ")",
    money(data.extra_charge)
  );
  addBreakdownRow("Fare before discount", money(data.raw_fare));
  addBreakdownRow(
    "Discount (" + data.discount_percent + "%)",
    "-" + money(data.discount_amount)
  );

  finalFare.textContent = "Estimated fare: " + money(data.final_fare);
  resultNote.textContent = data.note;
  resultPanel.hidden = false;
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
    resultPanel.hidden = true;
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
    resultPanel.hidden = true;
    showMessage(result.error, true);
    return;
  }
  showResult(result.data);
});

window.addEventListener("history:applied", async (event) => {
  if (event.detail.affected.includes("fare")) {
    resultPanel.hidden = true;
    await loadOptions();
  }
});

loadOptions();
