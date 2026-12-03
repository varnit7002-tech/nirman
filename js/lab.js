let user = null;
let openHouse = null;

requireUser().then(async loggedIn => {
    user = loggedIn;
    openHouse = await getOpenHouse(user);
    startChat();
    if (openHouse.design) loadHouse();
});
