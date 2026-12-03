cloudReady.then(() => {
    if (!cloud.user) location.href = "index.html";
});

for (const card of document.querySelectorAll(".role-card")) {
    card.addEventListener("click", async () => {
        await cloudReady;
        await cloud.saveUser({ role: card.dataset.role });
        location.href = homePageFor(cloud.user);
    });
}
