const form = document.getElementById("stop-form");
const modal = document.getElementById("stop-modal");
const openAddButton = document.getElementById("open-add-stop");
const mobileAddButton = document.getElementById("mobile-add-stop");
const editModeButton = document.getElementById("toggle-edit-mode");
const mobileEditModeButton = document.getElementById("mobile-toggle-edit-mode");
const actionsCol = document.getElementById("stop-actions-col");
const actionsHeader = document.getElementById("stop-actions-header");
const mobileFab = document.getElementById("stops-mobile-fab");
const mobileFabToggle = document.getElementById("stops-mobile-fab-toggle");
const mobileFabMenu = document.getElementById("stops-mobile-fab-menu");
const closeModalButton = document.getElementById("modal-close-button");
const idField = document.getElementById("stop-id");
const nameField = document.getElementById("stop-name");
const descriptionField = document.getElementById("stop-description");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const tableBody = document.getElementById("stops-body");
const searchField = document.getElementById("stops-search");
const stopsCount = document.getElementById("stops-count");
const sortToggle = document.getElementById("stops-sort-toggle");
const sortMenu = document.getElementById("stops-sort-menu");
const sortOptions = [...document.querySelectorAll(".stops-sort-option")];
let allStops = [];
let editMode = false;
let sortMode = "id";
const MAX_CONNECTION_BADGES = 5;

function renderConnectionBadges(cell) {
  const names = cell.connectionNames || [];
  const list = cell.querySelector(".connection-name-list");
  list.replaceChildren();

  if (names.length === 0) {
    const empty = document.createElement("span");
    empty.className = "connection-name-badge";
    empty.textContent = "—";
    list.appendChild(empty);
    return;
  }

  const badges = names.map((name) => {
    const badge = document.createElement("span");
    badge.className = "connection-name-badge";
    badge.textContent = name;
    badge.title = name;
    badge.style.flex = "none";
    badge.style.visibility = "hidden";
    list.appendChild(badge);
    return badge;
  });
  const moreBadge = document.createElement("span");
  moreBadge.className = "connection-more-badge";
  moreBadge.style.visibility = "hidden";
  list.appendChild(moreBadge);

  const availableWidth = list.clientWidth;
  const styles = getComputedStyle(list);
  const columnGap = Number.parseFloat(styles.columnGap) || 0;
  const rowGap = Number.parseFloat(styles.rowGap) || 0;
  const badgeWidths = badges.map((badge) => badge.getBoundingClientRect().width);
  let visibleCount = 0;
  const maxVisible = Math.min(names.length, MAX_CONNECTION_BADGES);

  for (let candidateCount = maxVisible; candidateCount >= 0; candidateCount -= 1) {
    const hiddenCount = names.length - candidateCount;
    moreBadge.textContent = `+${hiddenCount}`;
    moreBadge.hidden = hiddenCount === 0;
    const widths = badgeWidths.slice(0, candidateCount);
    if (hiddenCount > 0) widths.push(moreBadge.getBoundingClientRect().width);

    let rows = 1;
    let rowWidth = 0;
    let fits = true;
    for (const width of widths) {
      const badgeWidth = Math.min(width, availableWidth);
      const nextWidth = rowWidth === 0 ? badgeWidth : rowWidth + columnGap + badgeWidth;
      if (nextWidth > availableWidth) {
        rows += 1;
        rowWidth = badgeWidth;
      } else {
        rowWidth = nextWidth;
      }
      if (rows > 2) {
        fits = false;
        break;
      }
    }

    if (fits) {
      visibleCount = candidateCount;
      break;
    }
  }

  /* The list wraps, but keep the cap explicit for very narrow screens. */
  list.style.maxHeight = `calc(2 * ${badges[0]?.getBoundingClientRect().height || 0}px + ${rowGap}px)`;

  if (visibleCount < names.length) {
    const hiddenCount = names.length - visibleCount;
    moreBadge.textContent = `+${hiddenCount}`;
    moreBadge.hidden = false;
  } else {
    moreBadge.hidden = true;
  }

  badges.forEach((badge) => {
    badge.style.visibility = "";
  });
  moreBadge.style.visibility = "";

  badges.forEach((badge, index) => {
    badge.hidden = index >= visibleCount;
  });
}

function makeConnectionCell(stop) {
  const cell = document.createElement("td");
  cell.className = "align-middle stop-connections-cell";
  cell.dataset.label = "Connections";
  cell.connectionNames = stop.connected_stop_names || [];

  const list = document.createElement("div");
  list.className = "connection-name-list";
  cell.appendChild(list);
  renderConnectionBadges(cell);
  return cell;
}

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

function openModal() {
  window.setDialogOpen(modal, true);
  window.requestAnimationFrame(() => nameField.focus());
}

function closeModal() {
  window.setDialogOpen(modal, false);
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

function closeSortMenu() {
  sortMenu.hidden = true;
  sortToggle.setAttribute("aria-expanded", "false");
}

function setSortMode(mode) {
  sortMode = mode;
  sortOptions.forEach((option) => {
    const isSelected = option.dataset.sort === sortMode;
    option.setAttribute("aria-pressed", String(isSelected));
  });
  sortToggle.classList.toggle("is-active", sortMode !== "id");
  closeSortMenu();
  renderStops();
}

function renderStops() {
  const query = searchField.value.trim().toLocaleLowerCase();
  const stops = allStops.filter((stop) =>
    [stop.id, stop.name, stop.description].some((value) =>
      String(value).toLocaleLowerCase().includes(query)
    )
  );
  stops.sort((first, second) => {
    if (sortMode === "newest") return Number(second.id) - Number(first.id);
    if (sortMode === "name") return first.name.localeCompare(second.name, undefined, { sensitivity: "base" });
    return Number(first.id) - Number(second.id);
  });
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
    row.appendChild(makeConnectionCell(stop));

    if (editMode) {
      const actions = document.createElement("td");
      actions.className = "table-actions align-top text-right whitespace-nowrap";
      actions.dataset.label = "Actions";

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-maroon/20 bg-white px-2 text-sm font-medium text-maroon transition hover:border-maroon hover:bg-maroon hover:text-white focus:outline-none focus:ring-2 focus:ring-maroon/30";
      editButton.setAttribute("aria-label", `Edit ${stop.name}`);
      editButton.title = "Edit stop";
      editButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg><span>Edit</span>';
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
  if (!await window.confirmAction(question)) return;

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
  editModeButton.setAttribute("aria-label", editMode ? "Finish editing stops" : "Edit stops");
  editModeButton.title = editMode ? "Finish editing stops" : "Edit stops";
  mobileEditModeButton.setAttribute("aria-pressed", String(editMode));
  mobileEditModeButton.querySelector("span:first-child").textContent = editMode ? "Done editing" : "Edit stops";
  loadStops();
}

let mobileFabHideTimer;

function closeMobileFab() {
  window.clearTimeout(mobileFabHideTimer);
  mobileFabMenu.classList.remove("is-open");
  mobileFabToggle.setAttribute("aria-expanded", "false");
  mobileFabToggle.setAttribute("aria-label", "Open stop actions");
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
    mobileFabToggle.setAttribute("aria-label", "Close stop actions");
    mobileFab.classList.add("is-open");
  }
});

document.addEventListener("click", (event) => {
  if (!mobileFab.contains(event.target)) closeMobileFab();
  if (!sortToggle.contains(event.target) && !sortMenu.contains(event.target)) closeSortMenu();
});

sortToggle.addEventListener("click", () => {
  const isOpen = sortToggle.getAttribute("aria-expanded") === "true";
  sortMenu.hidden = isOpen;
  sortToggle.setAttribute("aria-expanded", String(!isOpen));
});

sortOptions.forEach((option) => {
  option.addEventListener("click", () => setSortMode(option.dataset.sort));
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

const resizeObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const cell = entry.target.closest(".stop-connections-cell");
    if (cell) renderConnectionBadges(cell);
  }
});

new MutationObserver(() => {
  document.querySelectorAll("#stops-table .stop-connections-cell .connection-name-list").forEach((list) => {
    resizeObserver.observe(list);
  });
}).observe(tableBody, { childList: true });

window.addEventListener("history:applied", (event) => {
  if (event.detail.affected.includes("stops")) loadStops();
});

loadStops();
