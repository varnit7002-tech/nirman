import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
    getAuth, setPersistence, browserSessionPersistence, onAuthStateChanged, signOut,
    GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword, signInWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
    getFirestore, doc, getDoc, setDoc, onSnapshot, collection, query, where, arrayUnion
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

const auth = getAuth(app);
const db = getFirestore(app);
const AI_ENABLED = false;
const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
    model: "gemini-2.5-flash",
    generationConfig: { responseMimeType: "application/json" }
});

await setPersistence(auth, browserSessionPersistence);

async function loadUser(authUser, name) {
    const ref = doc(db, "users", authUser.uid);
    const profile = (await getDoc(ref)).data() || {};
    const email = authUser.email.toLowerCase();

    cloud.user = {
        uid: authUser.uid,
        email,
        name: profile.name || name || authUser.displayName || email,
        role: profile.role || null,
        seen: profile.seen || {},
        dreamerChat: profile.dreamerChat || null
    };

    await setDoc(ref, { email, name: cloud.user.name }, { merge: true });
    return cloud.user;
}

const cloud = {
    user: null,

    signInWithGoogle: async () => loadUser((await signInWithPopup(auth, new GoogleAuthProvider())).user),
    signInWithEmail: async (email, password) => loadUser((await signInWithEmailAndPassword(auth, email, password)).user),
    signUpWithEmail: async (name, email, password) => loadUser((await createUserWithEmailAndPassword(auth, email, password)).user, name),
    askAI: async prompt => {
        if (!AI_ENABLED) throw new Error("AI is switched off until billing is set up");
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

    saveUser(fields) {
        Object.assign(cloud.user, fields);
        return cloud.saveDoc(`users/${cloud.user.uid}`, fields);
    },

    watchDoc(path, callback) {
        return onSnapshot(doc(db, path), snapshot =>
            callback(snapshot.data() || null, snapshot.metadata.hasPendingWrites));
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
