const loginMessage = document.getElementById("loginMessage");

const ERRORS = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/user-not-found": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/email-already-in-use": "This email already has an account. Click \"Log in\".",
    "auth/weak-password": "The password needs at least 6 characters.",
    "auth/operation-not-allowed": "Email login is not switched on in Firebase yet.",
    "auth/popup-closed-by-user": "The Google window was closed before logging in.",
    "auth/invalid-email": "This email doesn't look right. Check it and try again.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again."
};

const goHome = user => location.href = user.role && user.username ? homePageFor(user) : "role.html";

const keepLoginBox = document.getElementById("keepLoginBox");

async function tryLogin(login) {
    loginMessage.textContent = "Logging in...";
    await cloudReady;
    await cloud.setKeepLogin(keepLoginBox.checked);

    try {
        goHome(await login());
    } catch (error) {
        loginMessage.textContent = ERRORS[error.code] || error.message;
    }
}

cloudReady.then(() => {
    keepLoginBox.checked = cloud.keepsLogin();
    if (cloud.user) goHome(cloud.user);
});

document.getElementById("googleButton").addEventListener("click", () => tryLogin(() => cloud.signInWithGoogle()));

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

    const name = document.getElementById("nameInput").value.trim();
    const email = document.getElementById("emailInput").value.trim();
    const password = document.getElementById("passwordInput").value;

    if (event.submitter.value === "login") return tryLogin(() => cloud.signInWithEmail(email, password));
    if (!name) return loginMessage.textContent = "Type your name to create an account.";

    tryLogin(() => cloud.signUpWithEmail(name, email, password));
});
