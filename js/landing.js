const menuButton = document.getElementById("menuButton");
const navLinks = document.getElementById("navLinks");

function setMenuOpen(open) {
    navLinks.classList.toggle("open", open);
    menuButton.setAttribute("aria-expanded", open);
}

menuButton.addEventListener("click", () => setMenuOpen(!navLinks.classList.contains("open")));
navLinks.addEventListener("click", event => {
    if (event.target.closest("a")) setMenuOpen(false);
});
