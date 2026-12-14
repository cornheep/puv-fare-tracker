const form = document.getElementById("connection-form");
const modal = document.getElementById("connection-modal");
const openAddButton = document.getElementById("open-add-connection");
const closeModalButton = document.getElementById("modal-close-button");
const idField = document.getElementById("connection-id");
const stopASelect = document.getElementById("stop-a");
const stopBSelect = document.getElementById("stop-b");
const distanceField = document.getElementById("distance");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const tableBody = document.getElementById("connections-body");
const emptyNote = document.getElementById("empty-note");
const searchField = document.getElementById("connections-search");
let allConnections = [];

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
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("overflow-hidden");
  window.requestAnimationFrame(() => (idField.value ? distanceField : stopASelect).focus());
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
  tableBody.replaceChildren();
  emptyNote.hidden = allConnections.length > 0;

  for (const connection of connections) {
    const row = document.createElement("tr");
    row.appendChild(makeCell(connection.id));
    row.appendChild(makeCell(connection.stop_a_name));
    row.appendChild(makeCell(connection.stop_b_name));
    row.appendChild(makeCell(connection.distance_km));

    const actions = document.createElement("td");
    actions.className = "table-actions align-top whitespace-nowrap";
    actions.appendChild(makeButton("Edit distance", "btn-secondary mr-2", () => startEdit(connection)));
    actions.appendChild(makeButton("Delete", "btn-danger", () => deleteConnection(connection)));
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
  if (!confirm(question)) {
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

closeModalButton.addEventListener("click", closeAndReset);
cancelButton.addEventListener("click", closeAndReset);
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeAndReset();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!modal.classList.contains("hidden")) closeAndReset();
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

window.addEventListener("history:applied", (event) => {
  const affected = event.detail.affected;
  if (affected.includes("stops")) {
    loadStops();
  }
  if (affected.includes("connections")) {
    loadConnections();
  }
});

loadStops();
loadConnections();
