const form = document.getElementById("route-form");
const modal = document.getElementById("route-modal");
const openAddButton = document.getElementById("open-add-route");
const closeModalButton = document.getElementById("modal-close-button");
const editModeButton = document.getElementById("toggle-edit-mode");
const editModeIcons = editModeButton.querySelectorAll("svg");
const idField = document.getElementById("route-id");
const nameField = document.getElementById("route-name");
const descriptionField = document.getElementById("route-description");
const stopPicker = document.getElementById("stop-picker");
const stopSearch = document.getElementById("stop-search");
const addStopButton = document.getElementById("add-stop-button");
const selectedList = document.getElementById("selected-stops");
const selectedHint = document.getElementById("selected-hint");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const tableBody = document.getElementById("routes-body");
const actionsHeader = document.getElementById("route-actions-header");
const emptyNote = document.getElementById("empty-note");
const routesSearch = document.getElementById("routes-search");
const legPicker = document.getElementById("route-leg-picker");
const selectedLegsList = document.getElementById("selected-legs");
const compositionNote = document.getElementById("composition-note");
const composeButton = document.getElementById("compose-route-button");

let allStops = [];
let selectedStopIds = [];
let allRoutes = [];
let selectedLegIds = [];
let editMode = false;

function makeCell(text) {
  const cell = document.createElement("td");
  cell.textContent = text;
  cell.className = "align-top";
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
    .filter((stop) => stop.name.toLocaleLowerCase().includes(stopSearch.value.trim().toLocaleLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const stop of available) {
    const option = document.createElement("option");
    option.value = stop.id;
    option.textContent = stop.name;
    stopPicker.appendChild(option);
  }
}

function renderLegPicker() {
  legPicker.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a saved route";
  legPicker.appendChild(placeholder);
  for (const route of allRoutes) {
    const option = document.createElement("option");
    option.value = route.id;
    option.textContent = route.name + " (" + route.stops.map((stop) => stop.name).join(" -> ") + ")";
    legPicker.appendChild(option);
  }
}

function moveLeg(index, offset) {
  const target = index + offset;
  if (target < 0 || target >= selectedLegIds.length) return;
  [selectedLegIds[index], selectedLegIds[target]] = [selectedLegIds[target], selectedLegIds[index]];
  renderSelectedLegs();
}

function renderSelectedLegs() {
  selectedLegsList.replaceChildren();
  selectedLegIds.forEach((routeId, index) => {
    const route = allRoutes.find((item) => item.id === routeId);
    const item = document.createElement("li");
    item.className = "mb-1 flex flex-wrap items-center gap-1.5 rounded-lg border border-border-light bg-elevated-light px-3 py-2";
    const label = document.createElement("span");
    label.className = "min-w-[140px] flex-1";
    label.textContent = (index + 1) + ". " + (route ? route.name : "Route #" + routeId);
    item.appendChild(label);
    const up = makeButton("Up", "btn-secondary", () => moveLeg(index, -1));
    up.disabled = index === 0;
    up.setAttribute("aria-label", "Move leg " + (index + 1) + " up");
    const down = makeButton("Down", "btn-secondary", () => moveLeg(index, 1));
    down.disabled = index === selectedLegIds.length - 1;
    down.setAttribute("aria-label", "Move leg " + (index + 1) + " down");
    const remove = makeButton("Remove", "btn-danger", () => {
      selectedLegIds.splice(index, 1);
      renderSelectedLegs();
    });
    remove.setAttribute("aria-label", "Remove leg " + (index + 1));
    item.append(up, down, remove);
    selectedLegsList.appendChild(item);
  });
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
    item.className = "mb-1 flex flex-wrap items-center gap-1.5 rounded-lg border border-border-light bg-elevated-light px-3 py-2";
    selectedList.appendChild(item);
  });

  renderPicker();
}

function resetForm() {
  form.reset();
  idField.value = "";
  selectedStopIds = [];
  selectedLegIds = [];
  formTitle.textContent = "Create a route";
  saveButton.textContent = "Create route";
  compositionNote.hidden = true;
  renderSelected();
  renderSelectedLegs();
}

function openModal() {
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("overflow-hidden");
  window.requestAnimationFrame(() => nameField.focus());
}

function closeModal() {
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("overflow-hidden");
}

function closeAndReset() {
  resetForm();
  closeModal();
  clearMessage();
}

function startEdit(route) {
  clearMessage();
  idField.value = route.id;
  nameField.value = route.name;
  descriptionField.value = route.description;
  selectedStopIds = [...route.stop_ids];
  formTitle.textContent = "Edit route #" + route.id;
  saveButton.textContent = "Save changes";
  renderSelected();
  openModal();
}

function renderRoutes() {
  const query = routesSearch.value.trim().toLocaleLowerCase();
  const routes = allRoutes.filter((route) =>
    [route.id, route.name, route.description, ...route.stops.map((stop) => stop.name)]
      .some((value) => String(value).toLocaleLowerCase().includes(query))
  );
  tableBody.replaceChildren();
  emptyNote.hidden = allRoutes.length > 0;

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

    const stopsCell = makeCell(route.stops.map((stop) => stop.name).join(" -> "));
    if (route.unconnected_pairs.length > 0) {
      const warning = document.createElement("div");
      warning.className = "mt-1 rounded-md bg-gold-muted px-2 py-1 text-sm text-maroon-dark";
      warning.textContent = "No connection yet: " + route.unconnected_pairs.join("; ");
      stopsCell.appendChild(warning);
    }
    row.appendChild(stopsCell);

    if (editMode) {
      const actions = document.createElement("td");
      actions.className = "table-actions align-top";
      actions.appendChild(makeButton("Edit", "btn-secondary", () => startEdit(route)));
      actions.appendChild(makeButton("Delete", "btn-danger", () => deleteRoute(route)));
      row.appendChild(actions);
    }

    tableBody.appendChild(row);
  }
}

function setEditMode(enabled) {
  editMode = enabled;
  editModeButton.classList.toggle("border-maroon", editMode);
  editModeButton.classList.toggle("ring-2", editMode);
  editModeButton.classList.toggle("ring-maroon/30", editMode);
  editModeButton.setAttribute("aria-pressed", String(editMode));
  editModeButton.setAttribute("aria-label", editMode ? "Finish editing routes (Escape)" : "Edit routes (E)");
  editModeButton.title = editMode ? "Finish editing routes (Esc)" : "Edit routes (E)";
  editModeIcons[0].classList.toggle("hidden", editMode);
  editModeIcons[1].classList.toggle("hidden", !editMode);
  actionsHeader.hidden = !editMode;
  renderRoutes();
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
  allRoutes = result.data;
  renderRoutes();
  renderLegPicker();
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
    closeAndReset();
  }
  showMessage(result.message);
  loadRoutes();
}

addStopButton.addEventListener("click", () => {
  if (selectedStopIds.length >= 50) {
    showMessage("A route can have at most 50 stops.", true, [selectedList]);
    return;
  }
  if (stopPicker.value === "") {
    showMessage("Select a stop to add.", true, [stopPicker]);
    return;
  }
  selectedStopIds.push(Number(stopPicker.value));
  renderSelected();
  clearInvalidState(selectedList);
  showMessage("Stop added to the route draft.");
});

openAddButton.addEventListener("click", () => {
  resetForm();
  openModal();
});

closeModalButton.addEventListener("click", closeAndReset);
cancelButton.addEventListener("click", closeAndReset);
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeAndReset();
});

editModeButton.addEventListener("click", () => setEditMode(!editMode));

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!modal.classList.contains("hidden")) closeAndReset();
    if (editMode) setEditMode(false);
    return;
  }
  const target = event.target;
  const isTyping = target instanceof HTMLElement && (
    target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
  if (event.key.toLowerCase() === "e" && !event.altKey && !event.ctrlKey && !event.metaKey && !isTyping && modal.classList.contains("hidden")) {
    event.preventDefault();
    setEditMode(!editMode);
  }
});

stopSearch.addEventListener("input", renderPicker);
routesSearch.addEventListener("input", renderRoutes);

document.getElementById("add-leg-button").addEventListener("click", () => {
  if (legPicker.value === "") {
    showMessage("Select a saved route leg to add.", true, [legPicker]);
    return;
  }
  selectedLegIds.push(Number(legPicker.value));
  renderSelectedLegs();
  clearInvalidState(selectedLegsList);
  showMessage("Route leg added to the composition.");
});

composeButton.addEventListener("click", async () => {
  if (selectedLegIds.length < 2) {
    showMessage("Select at least two saved route legs to compose.", true, [selectedLegsList]);
    return;
  }
  const result = await apiRequest("/api/routes/compose", "POST", { route_ids: selectedLegIds });
  if (!result.success) {
    showMessage(result.error, true, [selectedLegsList]);
    compositionNote.textContent = result.error;
    compositionNote.className = "mt-2 text-sm text-red-700";
    compositionNote.hidden = false;
    return;
  }
  selectedStopIds = result.data.stop_ids;
  renderSelected();
  compositionNote.textContent = result.data.unconnected_pairs.length
    ? "Draft composed. No direct connection: " + result.data.unconnected_pairs.join("; ")
    : "Draft composed. The shared stops appear once; review the sequence before saving.";
  compositionNote.className = result.data.unconnected_pairs.length
    ? "mt-2 text-sm text-maroon-dark"
    : "mt-2 text-sm text-ink-muted";
  compositionNote.hidden = false;
  showMessage("Route composition added to the editable draft.");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (selectedStopIds.length < 2) {
    showMessage("A route needs at least 2 stops.", true, [selectedList]);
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
    const invalidField = result.error.toLowerCase().includes("route name") ? nameField : selectedList;
    showMessage(result.error, true, [invalidField]);
    return;
  }
  closeAndReset();
  showMessage(result.message);
  loadRoutes();
});

window.addEventListener("history:applied", (event) => {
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
  await loadRoutes();
}

start();
