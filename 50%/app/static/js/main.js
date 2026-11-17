async function apiRequest(url, method = "GET", body = null) {
  const options = { method: method, headers: { "Content-Type": "application/json" } };
  if (body !== null) {
    options.body = JSON.stringify(body);
  }
  try {
    const response = await fetch(url, options);
    return await response.json();
  } catch (problem) {
    return { success: false, error: "Could not reach the server or the response was invalid." };
  }
}

function showMessage(text, isError = false) {
  const box = document.getElementById("message");
  box.textContent = text;
  box.className = isError ? "message error" : "message";
  box.hidden = false;
}

function clearMessage() {
  const box = document.getElementById("message");
  box.hidden = true;
  box.textContent = "";
}
