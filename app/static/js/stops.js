const form = document.getElementById("stop-form");
const modal = document.getElementById("stop-modal");
const openAddButton = document.getElementById("open-add-stop");
const closeModalButton = document.getElementById("modal-close-button");
const editModeButton = document.getElementById("toggle-edit-mode");
const editModeIcons = editModeButton.querySelectorAll("svg");
const idField = document.getElementById("stop-id");
const nameField = document.getElementById("stop-name");
const descriptionField = document.getElementById("stop-description");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const tableBody = document.getElementById("stops-body");
const actionsCol = document.getElementById("stop-actions-col");
const actionsHeader = document.getElementById("stop-actions-header");
const searchField = document.getElementById("stops-search");
const stopsCount = document.getElementById("stops-count");
let allStops = [];
let editMode = false;

function makeCell(text, label, className = "") {
  const cell = document.createElement("td");
  cell.className = `align-middle ${className}`.trim();
  cell.dataset.label = label;

  if (className.includes("stop-id-cell") || className.includes("stop-connections-cell")) {
    const badge = document.createElement("span");
    badge.className = className.includes("stop-id-cell") ? "stop-id-badge" : "connection-badge";
    badge.textContent = text;
    cell.appendChild(badge);
  } else {
    cell.textContent = text;
  }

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

function resetForm() {
  form.reset();
  idField.value = "";
  formTitle.textContent = "Add a stop";
  saveButton.textContent = "Add stop";
}

function closeAndReset() {
  resetForm();
  closeModal();
  clearMessage();
}

function startEdit(stop) {
  clearMessage();
  idField.value = stop.id;
  nameField.value = stop.name;
  descriptionField.value = stop.description;
  formTitle.textContent = "Edit stop #" + stop.id;
  saveButton.textContent = "Save changes";
  openModal();
}

function renderStops() {
  const query = searchField.value.trim().toLocaleLowerCase();
  const stops = allStops.filter((stop) =>
    [stop.id, stop.name, stop.description].some((value) =>
      String(value).toLocaleLowerCase().includes(query)
    )
  );
  tableBody.replaceChildren();

  if (stopsCount) {
    if (allStops.length === 0) {
      stopsCount.textContent = "0 stops in the directory";
    } else if (query) {
      stopsCount.textContent = `Showing ${stops.length} of ${allStops.length} stops`;
    } else {
      stopsCount.textContent = `${allStops.length} ${allStops.length === 1 ? "stop" : "stops"} in the directory`;
    }
  }

  if (stops.length === 0 && allStops.length > 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = editMode ? 5 : 4;
    cell.className = "directory-empty text-center text-sm text-ink-muted";
    cell.dataset.label = "Search result";
    cell.textContent = `No stops match “${searchField.value.trim()}”. Try another name or ID.`;
    row.appendChild(cell);
    tableBody.appendChild(row);
    return;
  }

  for (const stop of stops) {
    const row = document.createElement("tr");
    row.appendChild(makeCell(stop.id, "No.", "stop-id-cell"));
    row.appendChild(makeCell(stop.name, "Name", "stop-name-cell"));
    row.appendChild(makeCell(stop.description || "—", "Description", "stop-description-cell"));
    row.appendChild(makeCell(stop.connection_count, "Connections", "stop-connections-cell"));

    const actions = document.createElement("td");
    actions.className = "table-actions align-top text-right";

    if (editMode) {
      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-maroon/20 bg-white text-maroon transition hover:border-maroon hover:bg-maroon hover:text-white focus:outline-none focus:ring-2 focus:ring-maroon/30";
      editButton.setAttribute("aria-label", `Edit ${stop.name}`);
      editButton.title = "Edit stop";
      editButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>';
      editButton.addEventListener("click", () => startEdit(stop));
      actions.appendChild(editButton);

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-700 transition hover:border-red-700 hover:bg-red-700 hover:text-white focus:outline-none focus:ring-2 focus:ring-red-200";
      deleteButton.setAttribute("aria-label", `Delete ${stop.name}`);
      deleteButton.title = "Delete stop";
      deleteButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v5"></path><path d="M14 11v5"></path></svg>';
      deleteButton.addEventListener("click", () => deleteStop(stop));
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
  allStops = result.data;
  renderStops();
}

async function deleteStop(stop) {
  const question = 'Delete the stop "' + stop.name + '"? Its connections will also be removed.';
  if (!confirm(question)) return;

  const result = await apiRequest("/api/stops/" + stop.id, "DELETE");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  if (idField.value === String(stop.id)) resetForm();
  showMessage(result.message);
  loadStops();
}

openAddButton.addEventListener("click", () => {
  resetForm();
  openModal();
});

closeModalButton.addEventListener("click", closeAndReset);
cancelButton.addEventListener("click", closeAndReset);

modal.addEventListener("click", (event) => {
  if (event.target === modal) closeAndReset();
});

function setEditMode(enabled) {
  editMode = enabled;
  editModeButton.classList.toggle("border-maroon", editMode);
  editModeButton.classList.toggle("ring-2", editMode);
  editModeButton.classList.toggle("ring-maroon/30", editMode);
  editModeButton.setAttribute("aria-pressed", String(editMode));
  editModeButton.setAttribute("aria-label", editMode ? "Finish editing stops (Escape)" : "Edit stops (E)");
  editModeButton.title = editMode ? "Finish editing stops (Esc)" : "Edit stops (E)";
  editModeIcons[0].classList.toggle("hidden", editMode);
  editModeIcons[1].classList.toggle("hidden", !editMode);
  actionsCol.hidden = !editMode;
  actionsHeader.hidden = !editMode;
  loadStops();
}

editModeButton.addEventListener("click", () => {
  setEditMode(!editMode);
});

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

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = { name: nameField.value, description: descriptionField.value };
  const editingId = idField.value;

  let result;
  if (editingId) {
    result = await apiRequest("/api/stops/" + editingId, "PUT", payload);
  } else {
    result = await apiRequest("/api/stops", "POST", payload);
  }

  if (!result.success) {
    const invalidField = result.error.toLowerCase().includes("description") ? descriptionField : nameField;
    showMessage(result.error, true, [invalidField]);
    return;
  }
  closeAndReset();
  showMessage(result.message);
  loadStops();
});

searchField.addEventListener("input", renderStops);

window.addEventListener("history:applied", (event) => {
  if (event.detail.affected.includes("stops")) loadStops();
});

loadStops();
