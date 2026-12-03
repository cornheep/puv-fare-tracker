const form = document.getElementById("stop-form");
const idField = document.getElementById("stop-id");
const nameField = document.getElementById("stop-name");
const descriptionField = document.getElementById("stop-description");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const tableBody = document.getElementById("stops-body");
const emptyNote = document.getElementById("empty-note");

function makeCell(text, className = "") {
  const cell = document.createElement("td");
  cell.textContent = text;
  cell.className = `align-top ${className}`.trim();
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

function resetForm() {
  form.reset();
  idField.value = "";
  formTitle.textContent = "Add a stop";
  saveButton.textContent = "Add stop";
  cancelButton.hidden = true;
}

function startEdit(stop) {
  clearMessage();
  idField.value = stop.id;
  nameField.value = stop.name;
  descriptionField.value = stop.description;
  formTitle.textContent = "Edit stop #" + stop.id;
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  form.scrollIntoView({ behavior: "smooth" });
  nameField.focus();
}

function renderStops(stops) {
  tableBody.replaceChildren();
  emptyNote.hidden = stops.length > 0;

  for (const stop of stops) {
    const row = document.createElement("tr");
    row.appendChild(makeCell(stop.id));
    row.appendChild(makeCell(stop.name));
    row.appendChild(makeCell(stop.description));
    row.appendChild(makeCell(stop.connection_count));

    const actions = document.createElement("td");
    actions.className = "table-actions align-top";
    actions.appendChild(makeButton("Edit", "btn-secondary", () => startEdit(stop)));
    actions.appendChild(makeButton("Delete", "btn-danger", () => deleteStop(stop)));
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
  renderStops(result.data);
}

async function deleteStop(stop) {
  const question =
    'Delete the stop "' + stop.name + '"? Its connections and saved-route entries will be removed. ' +
    "Routes must retain at least two stops.";
  if (!confirm(question)) {
    return;
  }
  const result = await apiRequest("/api/stops/" + stop.id, "DELETE");
  if (!result.success) {
    showMessage(result.error, true);
    return;
  }
  if (idField.value === String(stop.id)) {
    resetForm();
  }
  showMessage(result.message);
  loadStops();
}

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
    showMessage(result.error, true);
    return;
  }
  showMessage(result.message);
  resetForm();
  loadStops();
});

cancelButton.addEventListener("click", () => {
  resetForm();
  clearMessage();
});

window.addEventListener("undo:complete", (event) => {
  if (event.detail.affected.includes("stops")) {
    loadStops();
  }
});

loadStops();
