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
  return cell;
}

function makeButton(label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.className = className;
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
    label.className = "stop-label";
    label.textContent = index + 1 + ". " + stopName(stopId);
    item.appendChild(label);

    const up = makeButton("Up", "small secondary", () => moveStop(index, -1));
    up.disabled = index === 0;
    const down = makeButton("Down", "small secondary", () => moveStop(index, 1));
    down.disabled = index === selectedStopIds.length - 1;
    item.appendChild(up);
    item.appendChild(down);
    item.appendChild(makeButton("Remove", "small danger", () => removeStop(index)));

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
      description.className = "note";
      description.textContent = route.description;
      nameCell.appendChild(description);
    }
    row.appendChild(nameCell);

    const stopsCell = makeCell(route.stops.map((stop) => stop.name).join(" \u2192 "));
    if (route.unconnected_pairs.length > 0) {
      const warning = document.createElement("div");
      warning.className = "warning";
      warning.textContent = "No connection yet: " + route.unconnected_pairs.join("; ");
      stopsCell.appendChild(warning);
    }
    row.appendChild(stopsCell);

    const actions = document.createElement("td");
    actions.className = "actions";
    actions.appendChild(makeButton("Edit", "small secondary", () => startEdit(route)));
    actions.appendChild(makeButton("Delete", "small danger", () => deleteRoute(route)));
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

async function start() {
  await loadStops();
  loadRoutes();
}

start();
