const form = document.getElementById("connection-form");
const modal = document.getElementById("connection-modal");
const openAddButton = document.getElementById("open-add-connection");
const mobileAddButton = document.getElementById("mobile-add-connection");
const editModeButton = document.getElementById("toggle-edit-mode");
const mobileEditModeButton = document.getElementById("mobile-toggle-edit-mode");
const actionsCol = document.getElementById("connection-actions-col");
const actionsHeader = document.getElementById("connection-actions-header");
const mobileFab = document.getElementById("connections-mobile-fab");
const mobileFabToggle = document.getElementById("connections-mobile-fab-toggle");
const mobileFabMenu = document.getElementById("connections-mobile-fab-menu");
const closeModalButton = document.getElementById("modal-close-button");
const idField = document.getElementById("connection-id");
const stopASelect = document.getElementById("stop-a");
const stopBSelect = document.getElementById("stop-b");
const distanceField = document.getElementById("distance");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const tableBody = document.getElementById("connections-body");
const searchField = document.getElementById("connections-search");
const connectionsCount = document.getElementById("connections-count");
const sortToggle = document.getElementById("connections-sort-toggle");
const sortMenu = document.getElementById("connections-sort-menu");
const sortOptions = [...document.querySelectorAll("#connections-sort-menu .stops-sort-option")];
let allConnections = [];
let editMode = false;
let sortMode = "id";

function makeCell(text, label, className = "") {
  const cell = document.createElement("td");
  cell.className = `align-middle ${className}`.trim();
  cell.dataset.label = label;

  if (className.includes("stop-id-cell")) {
    const badge = document.createElement("span");
    badge.className = "stop-id-badge";
    badge.textContent = text;
    cell.appendChild(badge);
  } else {
    cell.textContent = text;
  }

  return cell;
}

function fillStopSelect(select, stops) {
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a stop";
  select.appendChild(placeholder);

  const sorted = [...stops].sort((a, b) => a.name.localeCompare(b.name));
  for (const stop of sorted) {
    const option = document.createElement("option");
    option.value = stop.id;
    option.textContent = stop.name;
    select.appendChild(option);
  }
}

function resetForm() {
  form.reset();
  idField.value = "";
  stopASelect.disabled = false;
  stopBSelect.disabled = false;
  formTitle.textContent = "Add a connection";
  saveButton.textContent = "Add connection";
}

function openModal() {
  window.setDialogOpen(modal, true);
  window.requestAnimationFrame(() => (idField.value ? distanceField : stopASelect).focus());
}

function closeModal() {
  window.setDialogOpen(modal, false);
}

function closeAndReset() {
  resetForm();
  closeModal();
  clearMessage();
}

function startEdit(connection) {
  clearMessage();
  idField.value = connection.id;
  stopASelect.value = connection.stop_a_id;
  stopBSelect.value = connection.stop_b_id;
  stopASelect.disabled = true;
  stopBSelect.disabled = true;
  distanceField.value = connection.distance_km;
  formTitle.textContent = "Edit distance of connection #" + connection.id;
  saveButton.textContent = "Save distance";
  openModal();
}

function renderConnections() {
  const query = searchField.value.trim().toLocaleLowerCase();
  const connections = allConnections.filter((connection) =>
    [connection.id, connection.stop_a_name, connection.stop_b_name, connection.distance_km]
      .some((value) => String(value).toLocaleLowerCase().includes(query))
  );
  connections.sort((first, second) => {
    if (sortMode === "newest") return Number(second.id) - Number(first.id);
    if (sortMode === "name") {
      const firstName = `${first.stop_a_name} ${first.stop_b_name}`;
      const secondName = `${second.stop_a_name} ${second.stop_b_name}`;
      return firstName.localeCompare(secondName, undefined, { sensitivity: "base" });
    }
    if (sortMode === "oldest") return Number(first.id) - Number(second.id);
    return Number(first.id) - Number(second.id);
  });
  tableBody.replaceChildren();

  if (connectionsCount) {
    if (allConnections.length === 0) {
      connectionsCount.textContent = "0 connections in the directory";
    } else if (query) {
      connectionsCount.textContent = `Showing ${connections.length} of ${allConnections.length} connections`;
    } else {
      connectionsCount.textContent = `${allConnections.length} ${allConnections.length === 1 ? "connection" : "connections"} in the directory`;
    }
  }

  if (connections.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = editMode ? 5 : 4;
    cell.className = "directory-empty text-center text-sm text-ink-muted";
    cell.dataset.label = allConnections.length === 0 ? "Empty directory" : "Search result";
    cell.textContent = allConnections.length === 0
      ? "No connections yet. Add one to start linking stops."
      : `No connections match “${searchField.value.trim()}”. Try another stop or distance.`;
    row.appendChild(cell);
    tableBody.appendChild(row);
    return;
  }

  for (const connection of connections) {
    const row = document.createElement("tr");
    row.appendChild(makeCell(connection.id, "No.", "stop-id-cell"));
    row.appendChild(makeCell(connection.stop_a_name, "First stop", "font-medium text-ink"));
    row.appendChild(makeCell(connection.stop_b_name, "Second stop", "font-medium text-ink"));
    const distanceCell = makeCell("", "Distance (km)", "tabular-nums");
    const distanceValue = document.createElement("span");
    distanceValue.textContent = `${connection.distance_km} km`;
    distanceCell.appendChild(distanceValue);
    row.appendChild(distanceCell);

    if (editMode) {
      const actions = document.createElement("td");
      actions.className = "table-actions align-middle text-right whitespace-nowrap";
      actions.dataset.label = "Actions";

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-maroon/20 bg-white px-2 text-sm font-medium text-maroon transition hover:border-maroon hover:bg-maroon hover:text-white focus:outline-none focus:ring-2 focus:ring-maroon/30";
      editButton.setAttribute("aria-label", `Edit distance between ${connection.stop_a_name} and ${connection.stop_b_name}`);
      editButton.title = "Edit distance";
      editButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg><span>Edit</span>';
      editButton.addEventListener("click", () => startEdit(connection));
      actions.appendChild(editButton);

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-700 transition hover:border-red-700 hover:bg-red-700 hover:text-white focus:outline-none focus:ring-2 focus:ring-red-200";
      deleteButton.setAttribute("aria-label", `Delete connection between ${connection.stop_a_name} and ${connection.stop_b_name}`);
      deleteButton.title = "Delete connection";
      deleteButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v5"></path><path d="M14 11v5"></path></svg>';
      deleteButton.addEventListener("click", () => deleteConnection(connection));
      actions.appendChild(deleteButton);
      row.appendChild(actions);
    }

    tableBody.appendChild(row);
  }
}

async function loadStops() {
  const result = await apiRequest("/api/stops");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  fillStopSelect(stopASelect, result.data);
  fillStopSelect(stopBSelect, result.data);
}

async function loadConnections() {
  const result = await apiRequest("/api/connections");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  allConnections = result.data;
  renderConnections();
}

async function deleteConnection(connection) {
  const question =
    "Delete the connection between " + connection.stop_a_name + " and " + connection.stop_b_name +
    "? Routes that use it will not be able to calculate fares.";
  if (!await window.confirmAction(question)) {
    return;
  }
  const result = await apiRequest("/api/connections/" + connection.id, "DELETE");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  if (idField.value === String(connection.id)) {
    closeAndReset();
  }
  showMessage(result.message);
  loadConnections();
}

openAddButton.addEventListener("click", () => {
  resetForm();
  openModal();
});

mobileAddButton.addEventListener("click", () => {
  closeMobileFab();
  resetForm();
  openModal();
});

function setEditMode(enabled) {
  editMode = enabled;
  actionsCol.hidden = !editMode;
  actionsHeader.hidden = !editMode;
  editModeButton.classList.toggle("text-maroon", editMode);
  editModeButton.classList.toggle("text-white", false);
  const editIcons = editModeButton.querySelectorAll("svg");
  editIcons[0].classList.toggle("hidden", editMode);
  editIcons[1].classList.toggle("hidden", !editMode);
  editModeButton.querySelector("span").textContent = editMode ? "Close" : "Edit";
  editModeButton.setAttribute("aria-pressed", String(editMode));
  editModeButton.setAttribute("aria-label", editMode ? "Finish editing connections" : "Edit connections");
  editModeButton.title = editMode ? "Finish editing connections" : "Edit connections";
  mobileEditModeButton.setAttribute("aria-pressed", String(editMode));
  mobileEditModeButton.querySelector("span:first-child").textContent = editMode ? "Done editing" : "Edit connections";
  loadConnections();
}

let mobileFabHideTimer;

function closeMobileFab() {
  window.clearTimeout(mobileFabHideTimer);
  mobileFabMenu.classList.remove("is-open");
  mobileFabToggle.setAttribute("aria-expanded", "false");
  mobileFabToggle.setAttribute("aria-label", "Open connection actions");
  mobileFab.classList.remove("is-open");
  mobileFabHideTimer = window.setTimeout(() => {
    mobileFabMenu.hidden = true;
  }, 180);
}

function toggleEditMode() {
  setEditMode(!editMode);
  closeMobileFab();
}

editModeButton.addEventListener("click", toggleEditMode);
mobileEditModeButton.addEventListener("click", toggleEditMode);
mobileFabToggle.addEventListener("click", () => {
  const isOpen = mobileFabToggle.getAttribute("aria-expanded") === "true";
  if (isOpen) {
    closeMobileFab();
  } else {
    window.clearTimeout(mobileFabHideTimer);
    mobileFabMenu.hidden = false;
    requestAnimationFrame(() => mobileFabMenu.classList.add("is-open"));
    mobileFabToggle.setAttribute("aria-expanded", "true");
    mobileFabToggle.setAttribute("aria-label", "Close connection actions");
    mobileFab.classList.add("is-open");
  }
});

document.addEventListener("click", (event) => {
  if (!mobileFab.contains(event.target)) closeMobileFab();
  if (!sortToggle.contains(event.target) && !sortMenu.contains(event.target)) closeSortMenu();
});

closeModalButton.addEventListener("click", closeAndReset);
cancelButton.addEventListener("click", closeAndReset);
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeAndReset();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!modal.classList.contains("hidden")) closeAndReset();
    if (!sortMenu.hidden) {
      closeSortMenu();
      sortToggle.focus();
    }
    closeMobileFab();
    return;
  }

  const tag = document.activeElement?.tagName;
  const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable;
  if (isTyping || event.metaKey || event.ctrlKey || event.altKey || !modal.classList.contains("hidden")) {
    return;
  }

  if (event.key === "/") {
    event.preventDefault();
    searchField.focus();
  } else if (event.key.toLowerCase() === "n" || event.key.toLowerCase() === "a") {
    event.preventDefault();
    resetForm();
    openModal();
  } else if (event.key.toLowerCase() === "e") {
    event.preventDefault();
    toggleEditMode();
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const distance = parseFloat(distanceField.value);
  if (Number.isNaN(distance)) {
    showMessage("Enter a valid distance in kilometers.", true, [distanceField]);
    return;
  }

  const editingId = idField.value;
  let result;
  if (editingId) {
    result = await apiRequest("/api/connections/" + editingId, "PUT", { distance_km: distance });
  } else {
    if (stopASelect.value === "" || stopBSelect.value === "") {
      showMessage("Select both stops.", true, [
        ...(stopASelect.value === "" ? [stopASelect] : []),
        ...(stopBSelect.value === "" ? [stopBSelect] : []),
      ]);
      return;
    }
    result = await apiRequest("/api/connections", "POST", {
      stop_a_id: Number(stopASelect.value),
      stop_b_id: Number(stopBSelect.value),
      distance_km: distance,
    });
  }

  if (!result.success) {
    const invalidFields = result.error.toLowerCase().includes("already connected")
      ? [stopASelect, stopBSelect]
      : result.error.toLowerCase().includes("distance") ? [distanceField] : [];
    showMessage(result.error, true, invalidFields);
    return;
  }
  closeAndReset();
  showMessage(result.message);
  loadConnections();
});

searchField.addEventListener("input", renderConnections);

sortOptions.forEach((option) => {
  option.addEventListener("click", () => setSortMode(option.dataset.sort));
});

function closeSortMenu() {
  sortMenu.hidden = true;
  sortToggle.setAttribute("aria-expanded", "false");
}

function setSortMode(mode) {
  sortMode = mode;
  sortOptions.forEach((option) => {
    option.setAttribute("aria-pressed", String(option.dataset.sort === sortMode));
  });
  sortToggle.classList.toggle("is-active", sortMode !== "id");
  closeSortMenu();
  renderConnections();
}

window.addEventListener("history:applied", (event) => {
  const affected = event.detail.affected;
  if (affected.includes("stops")) {
    loadStops();
  }
  if (affected.includes("connections")) {
    loadConnections();
  }
});

sortToggle.addEventListener("click", () => {
  const isOpen = sortToggle.getAttribute("aria-expanded") === "true";
  sortMenu.hidden = isOpen;
  sortToggle.setAttribute("aria-expanded", String(!isOpen));
});

loadStops();
loadConnections();