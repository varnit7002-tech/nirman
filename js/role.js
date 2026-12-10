const usernameInput = document.getElementById("usernameInput");
const usernameMessage = document.getElementById("usernameMessage");

cloudReady.then(() => {
    if (!cloud.user) location.href = "login.html";
    else document.getElementById("usernameForm").hidden = !!cloud.user.username;
});

async function saveUsername() {
    if (cloud.user.username) return true;

    const username = cleanUsername(usernameInput.value);
    if (!isValidUsername(username)) {
        usernameMessage.textContent = "Pick a username first: 3 to 20 letters, numbers, _ or .";
        usernameInput.focus();
        return false;
    }

    try {
        await cloud.claimUsername(username);
        return true;
    } catch (error) {
        usernameMessage.textContent = error.message === "taken" ? `@${username} is already taken. Try another one.` : error.message;
        return false;
    }
}

document.getElementById("usernameForm").addEventListener("submit", event => event.preventDefault());

const suggestedRole = new URLSearchParams(location.search).get("role");

for (const card of document.querySelectorAll(".role-card")) {
    card.classList.toggle("suggested", card.dataset.role === suggestedRole);
    card.addEventListener("click", async () => {
        await cloudReady;
        if (!await saveUsername()) return;
        await cloud.saveUser({ role: card.dataset.role });
        location.href = homePageFor(cloud.user);
    });
}
