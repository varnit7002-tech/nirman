import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
    getAuth, setPersistence, browserSessionPersistence, browserLocalPersistence, onAuthStateChanged, signOut,
    GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
    getFirestore, doc, getDoc, setDoc, onSnapshot, collection, query, where, arrayUnion, runTransaction, writeBatch
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-ai.js";

const app = initializeApp({
    apiKey: "AIzaSyAXYQWgKQd7QnGveqneWPsUBzj_PCcl_T4",
    authDomain: "nirman-35138.firebaseapp.com",
    projectId: "nirman-35138",
    storageBucket: "nirman-35138.firebasestorage.app",
    messagingSenderId: "86631410993",
    appId: "1:86631410993:web:06936348e3d6a3771bd410"
});

const aiApp = initializeApp({
    apiKey: "AIzaSyA4j_TReZ39J4_ZaDqyU92rwgC1CUjdRiE",
    authDomain: "nirman-ai-personal.firebaseapp.com",
    projectId: "nirman-ai-personal",
    storageBucket: "nirman-ai-personal.firebasestorage.app",
    messagingSenderId: "943528074882",
    appId: "1:943528074882:web:093410e6c70bbfb9b69e9b"
}, "ai");

const auth = getAuth(app);
const db = getFirestore(app);
const FIRST_USER_NUMBER = 10000001;
const model = getGenerativeModel(getAI(aiApp, { backend: new GoogleAIBackend() }), {
    model: "gemini-3.5-flash-lite",
    generationConfig: { responseMimeType: "application/json" }
});

const keepsLogin = () => localStorage.getItem("nirmanKeepLogin") !== "no";
const loginStorage = keep => keep ? browserLocalPersistence : browserSessionPersistence;

await setPersistence(auth, loginStorage(keepsLogin()));

async function loadUser(authUser, name) {
    const ref = doc(db, "users", authUser.uid);
    const profile = (await getDoc(ref)).data() || {};
    const email = authUser.email.toLowerCase();

    cloud.user = {
        uid: authUser.uid,
        email,
        name: profile.name || name || authUser.displayName || email,
        role: profile.role || null,
        username: profile.username || null,
        userNumber: profile.userNumber || null,
        seen: profile.seen || {},
        dreamerChat: profile.dreamerChat || null
    };

    await setDoc(ref, { email, name: cloud.user.name }, { merge: true });
    if (cloud.user.username) await setDoc(doc(db, "usernames", cloud.user.username), publicCard(), { merge: true });
    return cloud.user;
}

function publicCard(changes = {}) {
    const { uid, name, role, email, userNumber } = { ...cloud.user, ...changes };
    return { uid, name, role, email, userNumber };
}

const cloud = {
    user: null,
    keepsLogin,
    async setKeepLogin(keep) {
        localStorage.setItem("nirmanKeepLogin", keep ? "yes" : "no");
        await setPersistence(auth, loginStorage(keep));
    },

    signInWithGoogle: async () => loadUser((await signInWithPopup(auth, new GoogleAuthProvider())).user),
    signInWithEmail: async (email, password) => loadUser((await signInWithEmailAndPassword(auth, email, password)).user),
    signUpWithEmail: async (name, email, password) => loadUser((await createUserWithEmailAndPassword(auth, email, password)).user, name),
    sendPasswordReset: email => sendPasswordResetEmail(auth, email),
    askAI: async prompt => {
        return JSON.parse((await model.generateContent(prompt)).response.text());
    },

    signOut: async () => {
        await signOut(auth);
        cloud.user = null;
    },

    newId: collectionName => doc(collection(db, collectionName)).id,
    getDoc: async path => (await getDoc(doc(db, path))).data() || null,
    saveDoc: (path, fields) => setDoc(doc(db, path), fields, { merge: true }),
    replaceFields: (path, fields) => setDoc(doc(db, path), fields, { mergeFields: Object.keys(fields) }),
    pushToList: (path, field, item) => setDoc(doc(db, path), { [field]: arrayUnion(item) }, { merge: true }),

    async claimUsername(username) {
        const userNumber = await runTransaction(db, async transaction => {
            const nameRef = doc(db, "usernames", username);
            const counterRef = doc(db, "counters", "users");
            const userRef = doc(db, "users", cloud.user.uid);
            const [taken, counter, me] = await Promise.all([nameRef, counterRef, userRef].map(ref => transaction.get(ref)));

            if (taken.exists() && taken.data().uid !== cloud.user.uid) throw new Error("taken");

            const number = me.data()?.userNumber || counter.data()?.next || FIRST_USER_NUMBER;
            if (!me.data()?.userNumber) transaction.set(counterRef, { next: number + 1 }, { merge: true });
            transaction.set(nameRef, publicCard({ userNumber: number }));
            transaction.set(userRef, { username, userNumber: number }, { merge: true });
            return number;
        });

        Object.assign(cloud.user, { username, userNumber });
    },

    async findUser(username) {
        const card = await cloud.getDoc(`usernames/${username}`);
        return card && { ...card, username };
    },

    async countUsers() {
        return ((await cloud.getDoc("counters/users"))?.next || FIRST_USER_NUMBER) - FIRST_USER_NUMBER;
    },

    saveUser(fields) {
        Object.assign(cloud.user, fields);
        if ("role" in fields && cloud.user.username) cloud.saveDoc(`usernames/${cloud.user.username}`, { role: fields.role });
        return cloud.saveDoc(`users/${cloud.user.uid}`, fields);
    },

    watchDoc(path, callback, onError) {
        return onSnapshot(doc(db, path), snapshot =>
            callback(snapshot.data() || null, snapshot.metadata.hasPendingWrites), onError);
    },

    deleteProject(projectId) {
        const batch = writeBatch(db);
        batch.delete(doc(db, "houses", `project_${projectId}`));
        batch.delete(doc(db, "projects", projectId));
        return batch.commit();
    },
    resetProjectPlan(projectId, message) {
        const batch = writeBatch(db);
        batch.set(doc(db, "houses", `project_${projectId}`), { house: null, history: [] }, { merge: true });
        batch.set(doc(db, "projects", projectId), { designId: null, messages: arrayUnion(message) }, { merge: true });
        return batch.commit();
    },
    watchMyProjects(callback) {
        const found = { architect: [], dreamer: [] };
        const report = () => callback([...found.architect, ...found.dreamer].sort((a, b) => b.createdAt - a.createdAt));

        const watch = (role, field, value) => onSnapshot(
            query(collection(db, "projects"), where(field, "==", value)),
            snapshot => {
                found[role] = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
                report();
            }
        );

        watch("architect", "architectUid", cloud.user.uid);
        watch("dreamer", "dreamerEmail", cloud.user.email);
    }
};

window.cloud = cloud;

const stopWatchingLogin = onAuthStateChanged(auth, async authUser => {
    stopWatchingLogin();
    if (authUser) await loadUser(authUser);
    window.dispatchEvent(new Event("nirman:cloud-ready"));
});
