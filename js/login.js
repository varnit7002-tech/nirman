const loginMessage = document.getElementById("loginMessage");
const submitButton = document.getElementById("submitButton");
const params = new URLSearchParams(location.search);

const ERRORS = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/user-not-found": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/email-already-in-use": "This email already has an account. Sign in instead.",
    "auth/weak-password": "The password needs at least 6 characters.",
    "auth/operation-not-allowed": "Email login is not switched on in Firebase yet.",
    "auth/popup-closed-by-user": "The Google window was closed before logging in.",
    "auth/invalid-email": "This email doesn't look right. Check it and try again.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again."
};

const MODES = {
    login: { title: "Welcome back", subtitle: "Sign in to continue to your projects.", button: "Sign In", busy: "Signing in..." },
    signup: { title: "Create your account", subtitle: "Start designing your home with Nirman.", button: "Create Account", busy: "Creating your account..." }
};

let mode = params.get("mode") === "signup" ? "signup" : "login";

function showMode(newMode) {
    mode = newMode;
    const text = MODES[mode];
    document.body.dataset.mode = mode;
    document.title = `Nirman – ${text.button}`;
    document.getElementById("authTitle").textContent = text.title;
    document.getElementById("authSubtitle").textContent = text.subtitle;
    document.getElementById("passwordInput").autocomplete = mode === "signup" ? "new-password" : "current-password";
    submitButton.textContent = text.button;
    submitButton.value = mode;
    loginMessage.textContent = "";
}

const roleAfterSignUp = params.get("role");
const goHome = user => {
    if (user.role && user.username) location.href = homePageFor(user);
    else location.href = roleAfterSignUp ? `role.html?role=${encodeURIComponent(roleAfterSignUp)}` : "role.html";
};

const keepLoginBox = document.getElementById("keepLoginBox");

async function tryLogin(login, busyText) {
    submitButton.disabled = true;
    loginMessage.textContent = busyText;
    await cloudReady;
    await cloud.setKeepLogin(keepLoginBox.checked);

    try {
        goHome(await login());
    } catch (error) {
        loginMessage.textContent = ERRORS[error.code] || error.message;
        submitButton.disabled = false;
    }
}

cloudReady.then(() => {
    keepLoginBox.checked = cloud.keepsLogin();
    if (cloud.user) goHome(cloud.user);
});

for (const link of document.querySelectorAll("[data-mode]")) {
    link.addEventListener("click", event => {
        event.preventDefault();
        showMode(link.dataset.mode);
        history.replaceState(null, "", link.href);
    });
}

for (const button of document.querySelectorAll(".show-password")) {
    button.addEventListener("click", () => {
        const input = document.getElementById(button.getAttribute("aria-controls"));
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.textContent = show ? "Hide" : "Show";
        button.setAttribute("aria-pressed", show);
    });
}

document.getElementById("googleButton").addEventListener("click", () => tryLogin(() => cloud.signInWithGoogle(), "Signing in..."));

document.getElementById("forgotButton").addEventListener("click", async () => {
    const emailInput = document.getElementById("emailInput");
    const email = emailInput.value.trim();
    if (!email || !emailInput.checkValidity()) {
        emailInput.focus();
        return loginMessage.textContent = "Type your email above, then click \"Forgot password?\" again.";
    }

    loginMessage.textContent = "Sending...";
    await cloudReady;

    try {
        await cloud.sendPasswordReset(email);
        loginMessage.textContent = `If ${email} has an account, a link to choose a new password is on its way. Check your inbox and spam folder.`;
    } catch (error) {
        loginMessage.textContent = ERRORS[error.code] || error.message;
    }
});

document.getElementById("loginForm").addEventListener("submit", event => {
    event.preventDefault();
    if (submitButton.disabled) return;

    const name = document.getElementById("nameInput").value.trim();
    const emailInput = document.getElementById("emailInput");
    const email = emailInput.value.trim();
    const password = document.getElementById("passwordInput").value;

    if (!email || !emailInput.checkValidity()) return loginMessage.textContent = "Type a valid email address.";
    if (password.length < 6) return loginMessage.textContent = "The password needs at least 6 characters.";

    if (mode === "login") return tryLogin(() => cloud.signInWithEmail(email, password), MODES.login.busy);

    if (!name) return loginMessage.textContent = "Type your name to create an account.";
    if (password !== document.getElementById("confirmInput").value) return loginMessage.textContent = "The two passwords don't match.";

    tryLogin(() => cloud.signUpWithEmail(name, email, password), MODES.signup.busy);
});

showMode(mode);
