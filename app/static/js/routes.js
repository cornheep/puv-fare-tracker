const form = document.getElementById("route-form");
const modal = document.getElementById("route-modal");
const openAddButton = document.getElementById("open-add-route");
const mobileAddButton = document.getElementById("mobile-add-route");
const editModeButton = document.getElementById("toggle-edit-mode");
const mobileEditModeButton = document.getElementById("mobile-toggle-edit-mode");
const actionsCol = document.getElementById("route-actions-col");
const actionsHeader = document.getElementById("route-actions-header");
const mobileFab = document.getElementById("routes-mobile-fab");
const mobileFabToggle = document.getElementById("routes-mobile-fab-toggle");
const mobileFabMenu = document.getElementById("routes-mobile-fab-menu");
const closeModalButton = document.getElementById("modal-close-button");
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
const routesSearch = document.getElementById("routes-search");
const routesCount = document.getElementById("routes-count");
const legPicker = document.getElementById("route-leg-picker");
const selectedLegsList = document.getElementById("selected-legs");
const compositionNote = document.getElementById("composition-note");
const composeButton = document.getElementById("compose-route-button");
const pathStartPicker = document.getElementById("path-start-stop");
const pathEndPicker = document.getElementById("path-end-stop");
const findSequencesButton = document.getElementById("find-saved-sequences");
const pathCandidateLabel = document.getElementById("path-candidate-label");
const pathCandidatePicker = document.getElementById("path-candidate-picker");
const usePathSequenceButton = document.getElementById("use-path-sequence");
const pathFinderNote = document.getElementById("path-finder-note");
const estimateReviewModal = document.getElementById("estimate-review-modal");
const estimateReviewTitle = document.getElementById("estimate-review-title");
const estimateReviewDescription = document.getElementById("estimate-review-description");
const estimateReviewEstimatesSection = document.getElementById("estimate-review-estimates-section");
const estimateReviewEstimates = document.getElementById("estimate-review-estimates");
const estimateReviewNoEstimates = document.getElementById("estimate-review-no-estimates");
const estimateReviewUnresolvedSection = document.getElementById("estimate-review-unresolved-section");
const estimateReviewUnresolved = document.getElementById("estimate-review-unresolved");
const estimateReviewCancel = document.getElementById("estimate-review-cancel");
const estimateReviewSave = document.getElementById("estimate-review-save");

let allStops = [];
let selectedStopIds = [];
let allRoutes = [];
let selectedLegIds = [];
let pathCandidates = [];
let editMode = false;
let resolveEstimateReview;

function closeEstimateReview(confirmed) {
  if (!resolveEstimateReview) return;
  window.setDialogOpen(estimateReviewModal, false);
  const resolve = resolveEstimateReview;
  resolveEstimateReview = null;
  resolve(confirmed);
}

function reviewEstimates(preview, isEditing) {
  estimateReviewTitle.textContent = isEditing ? "Review route changes" : "Review route distances";
  estimateReviewDescription.textContent = preview.estimates.length
    ? `We found ${preview.estimates.length} missing ${preview.estimates.length === 1 ? "connection" : "connections"} with available approximate distances.`
    : "No approximate distance is available for this route.";
  estimateReviewSave.textContent = isEditing ? "Save changes" : "Save route";

  estimateReviewEstimates.replaceChildren();
  for (const estimate of preview.estimates) {
    const item = document.createElement("li");
    item.className = "flex flex-wrap items-center justify-between gap-2 px-3.5 py-3";
    const pair = document.createElement("span");
    pair.className = "min-w-0 text-sm font-medium text-ink";
    pair.textContent = `${estimate.stop_a_name} to ${estimate.stop_b_name}`;
    const value = document.createElement("span");
    value.className = "inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums text-ink";
    value.textContent = `${estimate.distance_km} km`;
    const badge = document.createElement("span");
    badge.className = "rounded-md bg-gold-muted px-2 py-0.5 text-xs font-semibold text-maroon-dark";
    badge.textContent = "Approx.";
    value.appendChild(badge);
    item.append(pair, value);
    estimateReviewEstimates.appendChild(item);
  }
  estimateReviewEstimatesSection.hidden = preview.estimates.length === 0;
  estimateReviewNoEstimates.hidden = preview.estimates.length !== 0;
  estimateReviewNoEstimates.textContent = preview.existing_connections.length
    ? "All route pairs already have a saved connection."
    : "No coordinate data is available for the missing route pairs.";

  estimateReviewUnresolved.replaceChildren();
  for (const pair of preview.unresolved) {
    const item = document.createElement("li");
    item.className = "flex items-start gap-2 text-sm text-ink-muted";
    const marker = document.createElement("span");
    marker.className = "mt-0.5 text-maroon-dark";
    marker.setAttribute("aria-hidden", "true");
    marker.textContent = "•";
    const text = document.createElement("span");
    text.textContent = `${pair.stop_a_name} to ${pair.stop_b_name} has no coordinates; it will remain unconnected.`;
    item.append(marker, text);
    estimateReviewUnresolved.appendChild(item);
  }
  estimateReviewUnresolvedSection.hidden = preview.unresolved.length === 0;

  window.setDialogOpen(estimateReviewModal, true);
  requestAnimationFrame(() => estimateReviewCancel.focus());
  return new Promise((resolve) => {
    resolveEstimateReview = resolve;
  });
}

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

function renderPathStopPickers() {
  for (const [picker, placeholderText] of [
    [pathStartPicker, "Select a starting stop"],
    [pathEndPicker, "Select an ending stop"],
  ]) {
    picker.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = placeholderText;
    picker.appendChild(placeholder);
    for (const stop of allStops) {
      const option = document.createElement("option");
      option.value = stop.id;
      option.textContent = stop.name;
      picker.appendChild(option);
    }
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
  pathCandidates = [];
  formTitle.textContent = "Create a route";
  saveButton.textContent = "Create route";
  compositionNote.hidden = true;
  pathFinderNote.hidden = true;
  pathCandidateLabel.hidden = true;
  pathCandidatePicker.hidden = true;
  pathCandidatePicker.disabled = true;
  usePathSequenceButton.hidden = true;
  usePathSequenceButton.disabled = true;
  renderSelected();
  renderSelectedLegs();
}

function openModal() {
  window.setDialogOpen(modal, true);
  window.requestAnimationFrame(() => nameField.focus());
}

function closeModal() {
  window.setDialogOpen(modal, false);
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
  setSelectedPuvTypes(route.puv_types);
  openModal();
}

function renderRoutes() {
  const query = routesSearch.value.trim().toLocaleLowerCase();
  const routes = allRoutes.filter((route) =>
    [route.id, route.name, route.description, ...route.stops.map((stop) => stop.name)]
      .some((value) => String(value).toLocaleLowerCase().includes(query))
  );
  routes.sort((first, second) => {
    if (routesSortMode === "newest") return Number(second.id) - Number(first.id);
    if (routesSortMode === "name") {
      return first.name.localeCompare(second.name, undefined, { sensitivity: "base" });
    }
    if (routesSortMode === "oldest") return Number(first.id) - Number(second.id);
    return Number(first.id) - Number(second.id);
  });
  tableBody.replaceChildren();

  if (routesCount) {
    if (allRoutes.length === 0) {
      routesCount.textContent = "0 routes in the directory";
    } else if (query) {
      routesCount.textContent = `Showing ${routes.length} of ${allRoutes.length} routes`;
    } else {
      routesCount.textContent = `${allRoutes.length} ${allRoutes.length === 1 ? "route" : "routes"} in the directory`;
    }
  }

  if (routes.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = editMode ? 4 : 3;
    cell.className = "directory-empty text-center text-sm text-ink-muted";
    cell.dataset.label = allRoutes.length === 0 ? "Empty directory" : "Search result";
    cell.textContent = allRoutes.length === 0
      ? "No routes yet. Create one to get started."
      : `No routes match “${routesSearch.value.trim()}”. Try another route or stop name.`;
    row.appendChild(cell);
    tableBody.appendChild(row);
    return;
  }

  for (const route of routes) {
    const row = document.createElement("tr");
    row.appendChild(makeCell(route.id, "No.", "stop-id-cell"));

    const nameCell = makeCell("", "Route", "font-medium text-ink");
    const nameTitle = document.createElement("div");
    nameTitle.className = "font-semibold text-ink";
    nameTitle.textContent = cleanRouteDisplayText(route.name);
    nameCell.appendChild(nameTitle);
    if (route.description) {
      const description = document.createElement("div");
      description.className = "mt-0.5 text-sm font-normal text-ink-muted";
      description.textContent = cleanRouteDisplayText(route.description);
      nameCell.appendChild(description);
    }
    if (route.puv_types && route.puv_types.length) {
      const puvText = document.createElement("div");
      puvText.className = "mt-1 text-xs font-medium text-maroon";
      puvText.textContent = "PUV: " + route.puv_types
        .map((type) => type === "tricycle" ? "Tricycle / Pakyaw" : type.charAt(0).toUpperCase() + type.slice(1))
        .join(" • ");
      nameCell.appendChild(puvText);
    }
    row.appendChild(nameCell);

    const stopsCell = makeCell("", "Stops in order");
    const stopsText = document.createElement("div");
    stopsText.className = "text-sm leading-relaxed text-ink";
    stopsText.textContent = route.stops.map((stop) => stop.name).join(" → ");
    stopsCell.appendChild(stopsText);
    if (route.unconnected_pairs.length > 0) {
      const warning = document.createElement("div");
      warning.className = "mt-1.5 rounded-md bg-gold-muted px-2.5 py-1 text-xs font-medium text-maroon-dark";
      warning.textContent = "No connection yet: " + route.unconnected_pairs.join("; ");
      stopsCell.appendChild(warning);
    }
    row.appendChild(stopsCell);

    if (editMode) {
      const actions = document.createElement("td");
      actions.className = "table-actions align-middle text-right whitespace-nowrap";
      actions.dataset.label = "Actions";

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-maroon/20 bg-white px-2 text-sm font-medium text-maroon transition hover:border-maroon hover:bg-maroon hover:text-white focus:outline-none focus:ring-2 focus:ring-maroon/30";
      editButton.setAttribute("aria-label", `Edit ${route.name}`);
      editButton.title = "Edit route";
      editButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg><span>Edit</span>';
      editButton.addEventListener("click", () => startEdit(route));
      actions.appendChild(editButton);

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-700 transition hover:border-red-700 hover:bg-red-700 hover:text-white focus:outline-none focus:ring-2 focus:ring-red-200";
      deleteButton.setAttribute("aria-label", `Delete ${route.name}`);
      deleteButton.title = "Delete route";
      deleteButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v5"></path><path d="M14 11v5"></path></svg>';
      deleteButton.addEventListener("click", () => deleteRoute(route));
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
  renderSelected();
  renderPathStopPickers();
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
  if (!await window.confirmAction('Delete the route "' + route.name + '"?')) {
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

findSequencesButton.addEventListener("click", async () => {
  if (pathStartPicker.value === "" || pathEndPicker.value === "") {
    pathFinderNote.textContent = "Choose both endpoints first.";
    pathFinderNote.className = "mt-2 text-sm text-red-700";
    pathFinderNote.hidden = false;
    return;
  }
  const result = await apiRequest("/api/routes/find-sequences", "POST", {
    start_stop_id: Number(pathStartPicker.value),
    end_stop_id: Number(pathEndPicker.value),
  });
  pathCandidates = result.success ? result.data.candidates : [];
  pathCandidatePicker.replaceChildren();
  pathCandidates.forEach((candidate, index) => {
    const option = document.createElement("option");
    option.value = index;
    option.textContent = `${candidate.route_name}: ${candidate.stops.map((stop) => stop.name).join(" → ")}`;
    pathCandidatePicker.appendChild(option);
  });
  const found = result.success && pathCandidates.length > 0;
  pathFinderNote.textContent = result.success
    ? found
      ? `Found ${pathCandidates.length} matching saved ${pathCandidates.length === 1 ? "sequence" : "sequences"}.`
      : "No saved route contains these endpoints in this direction."
    : result.error;
  pathFinderNote.className = result.success ? "mt-2 text-sm text-ink-muted" : "mt-2 text-sm text-red-700";
  pathFinderNote.hidden = false;
  pathCandidateLabel.hidden = !found;
  pathCandidatePicker.hidden = !found;
  pathCandidatePicker.disabled = !found;
  usePathSequenceButton.hidden = !found;
  usePathSequenceButton.disabled = !found;
});

usePathSequenceButton.addEventListener("click", async () => {
  const candidate = pathCandidates[Number(pathCandidatePicker.value)];
  if (!candidate) return;
  if (selectedStopIds.length > 0 && !(await window.confirmAction("Replace the current stop draft with this saved route sequence?"))) {
    return;
  }
  selectedStopIds = [...candidate.stop_ids];
  renderSelected();
  pathFinderNote.textContent = `Draft replaced with the sequence from ${candidate.route_name}.`;
  pathFinderNote.className = "mt-2 text-sm text-ink-muted";
  pathFinderNote.hidden = false;
});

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
  editModeButton.setAttribute("aria-label", editMode ? "Finish editing routes" : "Edit routes");
  editModeButton.title = editMode ? "Finish editing routes" : "Edit routes";
  mobileEditModeButton.setAttribute("aria-pressed", String(editMode));
  mobileEditModeButton.querySelector("span:first-child").textContent = editMode ? "Done editing" : "Edit routes";
  loadRoutes();
}

let mobileFabHideTimer;

function closeMobileFab() {
  window.clearTimeout(mobileFabHideTimer);
  mobileFabMenu.classList.remove("is-open");
  mobileFabToggle.setAttribute("aria-expanded", "false");
  mobileFabToggle.setAttribute("aria-label", "Open route actions");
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
    mobileFabToggle.setAttribute("aria-label", "Close route actions");
    mobileFab.classList.add("is-open");
  }
});

document.addEventListener("click", (event) => {
  if (!mobileFab.contains(event.target)) closeMobileFab();
  if (!routesSortToggle.contains(event.target) && !routesSortMenu.contains(event.target)) closeRoutesSortMenu();
});

closeModalButton.addEventListener("click", closeAndReset);
cancelButton.addEventListener("click", closeAndReset);
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeAndReset();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (resolveEstimateReview) {
      closeEstimateReview(false);
      return;
    }
    if (!routesSortMenu.hidden) {
      closeRoutesSortMenu();
      routesSortToggle.focus();
    }
    if (!modal.classList.contains("hidden")) closeAndReset();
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
    routesSearch.focus();
  } else if (event.key.toLowerCase() === "n" || event.key.toLowerCase() === "a") {
    event.preventDefault();
    resetForm();
    openModal();
  } else if (event.key.toLowerCase() === "e") {
    event.preventDefault();
    toggleEditMode();
  }
});

estimateReviewCancel.addEventListener("click", () => closeEstimateReview(false));
estimateReviewSave.addEventListener("click", () => closeEstimateReview(true));
estimateReviewModal.addEventListener("click", (event) => {
  if (event.target === estimateReviewModal) closeEstimateReview(false);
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

const puvTypeInputs = Array.from(document.querySelectorAll('input[name="route-puv-type"]'));

function selectedPuvTypes() {
  return puvTypeInputs.filter((input) => input.checked).map((input) => input.value);
}

function setSelectedPuvTypes(types) {
  puvTypeInputs.forEach((input) => {
    input.checked = types.includes(input.value);
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();
  const routeMessage = document.getElementById("message");
  if (routeMessage) {
    routeMessage.hidden = true;
    routeMessage.dataset.visible = "false";
  }

  if (selectedStopIds.length < 2) {
    showMessage("A route needs at least 2 stops.", true, [selectedList]);
    return;
  }
  if (selectedPuvTypes().length === 0) {
    showMessage("Select at least one applicable PUV type.", true, [document.getElementById("puv-type-options")]);
    return;
  }

  const payload = {
    name: nameField.value,
    description: descriptionField.value,
    stop_ids: selectedStopIds,
    puv_types: selectedPuvTypes(),
  };
  const editingId = idField.value;

  const preview = await apiRequest("/api/routes/estimate-connections", "POST", {
    stop_ids: selectedStopIds,
  });
  if (!preview.success) {
    showMessage(preview.error, true, [selectedList]);
    return;
  }

  if (!(await reviewEstimates(preview.data, Boolean(editingId)))) return;
  payload.auto_connect = true;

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

const routesSortToggle = document.getElementById("routes-sort-toggle");
const routesSortMenu = document.getElementById("routes-sort-menu");
const routesSortOptions = [...document.querySelectorAll("#routes-sort-menu .stops-sort-option")];
let routesSortMode = "id";

function closeRoutesSortMenu() {
  routesSortMenu.hidden = true;
  routesSortToggle.setAttribute("aria-expanded", "false");
}

function setRoutesSortMode(mode) {
  routesSortMode = mode;
  routesSortOptions.forEach((option) => {
    option.setAttribute("aria-pressed", String(option.dataset.sort === routesSortMode));
  });
  routesSortToggle.classList.toggle("is-active", routesSortMode !== "id");
  closeRoutesSortMenu();
  renderRoutes();
}

routesSortToggle.addEventListener("click", () => {
  const isOpen = routesSortToggle.getAttribute("aria-expanded") === "true";
  routesSortMenu.hidden = isOpen;
  routesSortToggle.setAttribute("aria-expanded", String(!isOpen));
});

routesSortOptions.forEach((option) => {
  option.addEventListener("click", () => setRoutesSortMode(option.dataset.sort));
});

async function start() {
  await loadStops();
  await loadRoutes();
}

setSelectedPuvTypes(["jeepney", "tricycle"]);

start();

function cleanRouteDisplayText(text) {
  return text
    .replace(/\s*\(estimated\)\s*/gi, "")
    .replace(/\bestimates\b/gi, "approximations")
    .replace(/\bestimated\b/gi, "approximate")
    .trim();
}