const form = document.getElementById("route-form");
const idField = document.getElementById("route-id");
const nameField = document.getElementById("route-name");
const descriptionField = document.getElementById("route-description");
const stopPicker = document.getElementById("stop-picker");
const addStopButton = document.getElementById("add-stop-button");
const selectedList = document.getElementById("selected-stops");
const selectedHint = document.getElementById("selected-hint");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const tableBody = document.getElementById("routes-body");
const emptyNote = document.getElementById("empty-note");

let allStops = [];
let selectedStopIds = [];

function makeCell(text) {
  const cell = document.createElement("td");
  cell.textContent = text;
  cell.className = "border-b border-slate-200 px-2 py-2 align-top";
  return cell;
}

function makeButton(label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.className = `${className} cursor-pointer`;
  button.addEventListener("click", onClick);
  return button;
}

function stopName(stopId) {
  const stop = allStops.find((item) => item.id === stopId);
  return stop ? stop.name : "Stop #" + stopId;
}

function renderPicker() {
  stopPicker.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a stop to add";
  stopPicker.appendChild(placeholder);

  const available = allStops
    .filter((stop) => !selectedStopIds.includes(stop.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const stop of available) {
    const option = document.createElement("option");
    option.value = stop.id;
    option.textContent = stop.name;
    stopPicker.appendChild(option);
  }
}

function moveStop(index, offset) {
  const target = index + offset;
  if (target < 0 || target >= selectedStopIds.length) {
    return;
  }
  const moved = selectedStopIds[index];
  selectedStopIds[index] = selectedStopIds[target];
  selectedStopIds[target] = moved;
  renderSelected();
}

function removeStop(index) {
  selectedStopIds.splice(index, 1);
  renderSelected();
}

function renderSelected() {
  selectedList.replaceChildren();
  selectedHint.hidden = selectedStopIds.length > 0;

  selectedStopIds.forEach((stopId, index) => {
    const item = document.createElement("li");

    const label = document.createElement("span");
    label.className = "min-w-[140px] flex-1";
    label.textContent = index + 1 + ". " + stopName(stopId);
    item.appendChild(label);

    const up = makeButton("Up", "rounded-md bg-slate-500 px-2.5 py-1.5 text-sm text-white hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50", () => moveStop(index, -1));
    up.disabled = index === 0;
    const down = makeButton("Down", "rounded-md bg-slate-500 px-2.5 py-1.5 text-sm text-white hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50", () => moveStop(index, 1));
    down.disabled = index === selectedStopIds.length - 1;
    item.appendChild(up);
    item.appendChild(down);
    item.appendChild(makeButton("Remove", "rounded-md bg-red-700 px-2.5 py-1.5 text-sm text-white hover:bg-red-800", () => removeStop(index)));
    item.className = "mb-1 flex flex-wrap items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1.5";
    selectedList.appendChild(item);
  });

  renderPicker();
}

function resetForm() {
  form.reset();
  idField.value = "";
  selectedStopIds = [];
  formTitle.textContent = "Create a route";
  saveButton.textContent = "Create route";
  cancelButton.hidden = true;
  renderSelected();
}

function startEdit(route) {
  clearMessage();
  idField.value = route.id;
  nameField.value = route.name;
  descriptionField.value = route.description;
  selectedStopIds = [...route.stop_ids];
  formTitle.textContent = "Edit route #" + route.id;
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  renderSelected();
  form.scrollIntoView({ behavior: "smooth" });
  nameField.focus();
}

function renderRoutes(routes) {
  tableBody.replaceChildren();
  emptyNote.hidden = routes.length > 0;

  for (const route of routes) {
    const row = document.createElement("tr");
    row.appendChild(makeCell(route.id));

    const nameCell = makeCell(route.name);
    if (route.description) {
      const description = document.createElement("div");
      description.className = "text-sm text-slate-600";
      description.textContent = route.description;
      nameCell.appendChild(description);
    }
    row.appendChild(nameCell);

    const stopsCell = makeCell(route.stops.map((stop) => stop.name).join(" \u2192 "));
    if (route.unconnected_pairs.length > 0) {
      const warning = document.createElement("div");
      warning.className = "mt-1 rounded-md bg-amber-50 px-2 py-1 text-sm text-amber-900";
      warning.textContent = "No connection yet: " + route.unconnected_pairs.join("; ");
      stopsCell.appendChild(warning);
    }
    row.appendChild(stopsCell);

    const actions = document.createElement("td");
    actions.className = "whitespace-nowrap space-x-1 border-b border-slate-200 px-2 py-2 align-top";
    actions.appendChild(makeButton("Edit", "rounded-md bg-slate-500 px-2.5 py-1.5 text-sm text-white hover:bg-slate-600", () => startEdit(route)));
    actions.appendChild(makeButton("Delete", "rounded-md bg-red-700 px-2.5 py-1.5 text-sm text-white hover:bg-red-800", () => deleteRoute(route)));
    row.appendChild(actions);

    tableBody.appendChild(row);
  }
}

async function loadStops() {
  const result = await apiRequest("/api/stops");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  allStops = result.data;
  renderSelected();
}

async function loadRoutes() {
  const result = await apiRequest("/api/routes");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  renderRoutes(result.data);
}

async function deleteRoute(route) {
  if (!confirm('Delete the route "' + route.name + '"?')) {
    return;
  }
  const result = await apiRequest("/api/routes/" + route.id, "DELETE");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  if (idField.value === String(route.id)) {
    resetForm();
  }
  showMessage(result.message);
  loadRoutes();
}

addStopButton.addEventListener("click", () => {
  if (stopPicker.value === "") {
    showMessage("Select a stop to add.", true);
    return;
  }
  clearMessage();
  selectedStopIds.push(Number(stopPicker.value));
  renderSelected();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (selectedStopIds.length < 2) {
    showMessage("A route needs at least 2 stops.", true);
    return;
  }

  const payload = {
    name: nameField.value,
    description: descriptionField.value,
    stop_ids: selectedStopIds,
  };
  const editingId = idField.value;

  let result;
  if (editingId) {
    result = await apiRequest("/api/routes/" + editingId, "PUT", payload);
  } else {
    result = await apiRequest("/api/routes", "POST", payload);
  }

  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  showMessage(result.message);
  resetForm();
  loadRoutes();
});

cancelButton.addEventListener("click", () => {
  resetForm();
  clearMessage();
});

window.addEventListener("undo:complete", (event) => {
  const affected = event.detail.affected;
  if (affected.includes("stops")) {
    loadStops();
  }
  if (affected.includes("routes")) {
    loadRoutes();
  }
});

async function start() {
  await loadStops();
  loadRoutes();
}

start();
