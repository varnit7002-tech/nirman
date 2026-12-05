# Nirman manual test cases

Fill in **Result** with Pass or Fail, and write what you saw in **Notes** when something is wrong.
Tester: ________  Date: ________  Branch: `security-rules` (or newer)

## Test accounts

Make these once. The emails do not need to be real. Do not start them with `nirman-test-`.

| Person | Email | Password | Username | Role |
| --- | --- | --- | --- | --- |
| Architect 1 | arch1@example.com | test1234 | ar_one | Architect |
| Architect 2 | arch2@example.com | test1234 | ar_two | Architect |
| Dreamer 1 | ravi@example.com | test1234 | ravi_home | Dreamer |
| Dreamer 2 | priya@example.com | test1234 | priya_home | Dreamer |

---

## Part A: several accounts on one device

Untick "Keep me logged in on this device" every time you log in for these tests.
Then each browser tab keeps its own login, so one laptop can hold all four people.
Use one tab per person, or a normal window plus a private (incognito) window.
Run Nirman with VS Code Live Server and open `http://127.0.0.1:5500/index.html`.

### A1. Accounts and login

| ID | Test | Steps | Expected result | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| A1.1 | Sign up | Tab 1: type name, email `arch1@example.com`, password, press Sign up | Goes to the "pick a username" page | | |
| A1.2 | Username required | Press Architect without typing a username | Message: pick a username first; stays on the page | | |
| A1.3 | Bad username | Type `a!` and press Architect | Refused; stays on the page | | |
| A1.4 | Pick username and role | Type `ar_one`, press Architect | Architect home; top shows `@ar_one · ID 1000000X` | | |
| A1.5 | Next ID | Tab 2: sign up `ravi@example.com`, username `ravi_home`, Dreamer | Dreamer home; ID is one more than A1.4 | | |
| A1.6 | Taken username | Tab 3: sign up `priya@example.com`, try username `ravi_home` | "@ravi_home is already taken" | | |
| A1.7 | Finish third account | Use `priya_home`, Dreamer | Dreamer home with the next ID | | |
| A1.8 | Wrong password | Log out, log in with a wrong password | "Wrong email or password." | | |
| A1.9 | Log in again | Log in with the right password | Goes straight to the home page, no username asked | | |
| A1.10 | Reload | Press reload on any home page | Still logged in, same username and ID | | |
| A1.11 | Stay logged in | Log in with "Keep me logged in" ticked, close the browser, open Nirman again | Goes straight to your home page | | |
| A1.12 | One login per tab | Log in with the box unticked, open Nirman in a new tab | The new tab shows the login page | | |
| A1.13 | Forgot password, no email | Leave Email empty, click "Forgot password?" | Asks you to type your email first | | |
| A1.14 | Forgot password | Type a real email you can open, click "Forgot password?" | Message says a link is on its way; the email arrives (check spam) | | |
| A1.15 | New password works | Open the link in the email, choose a new password, log in with it | Logs in; the old password no longer works | | |

### A2. Role switch and people search

| ID | Test | Steps | Expected result | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| A2.1 | Switch role | Dreamer tab: press "⇄ Switch to Architect" | Architect home | | |
| A2.2 | Switch back | Press "⇄ Switch to Dreamer" | Dreamer home | | |
| A2.3 | Find a dreamer | Architect tab: Find a dreamer → Dreamer → `@ravi_home` → Find | Shows the name, `@ravi_home · dreamer · ID …` and "Invite to a project" | | |
| A2.4 | Wrong role | Search Dreamer → `ar_one` | "No dreamer with the username @ar_one (@ar_one is an architect)" | | |
| A2.5 | Unknown username | Search `nobody123` | "No … with the username @nobody123" | | |
| A2.6 | Find an architect | Dreamer tab: search Architect → `ar_one` | Shows the architect's card, no Invite button | | |

### A3. Exploring houses (dreamer, alone)

| ID | Test | Steps | Expected result | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| A3.1 | Greeting | Tap the big N | Chat opens; Nirman says and shows "Hi <name>!" | | |
| A3.2 | Show all | Type `show all houses` | 36 picture cards, 5 per row; page itself does not scroll | | |
| A3.3 | Search | Type `2 bhk under 900 sq ft` | 5 houses; Nirman says the short reply out loud | | |
| A3.4 | Design for a size | Type `make a 1500 sq ft house` | First card "Designed for you", about 1497 sq ft | | |
| A3.5 | Voice | Press the mic, say `3 bedrooms`, press Send | Words appear while speaking; houses with 3 bedrooms shown | | |
| A3.6 | Walk-through | Click a house picture | Walk-through page opens with that house in 3D | | |
| A3.7 | Walk inside | Press "Walk inside", use W A S D, hold Shift | Moves inside the house; Shift runs; Esc stops | | |
| A3.8 | Stairs | On a house with a first floor, walk to the stairs and up | Reaches the first floor, then the terrace; can walk back down | | |
| A3.9 | Doors and colours | Click a door; click a wall; pick a colour | Door opens; wall changes colour | | |
| A3.10 | Change this house | Press "✏️ Change this house" | Editor opens with the same house | | |
| A3.11 | Private copy | Change a wall in the editor, go back, open it again | Asked once: start again or keep changes | | |

### A4. Editor (any one account)

| ID | Test | Steps | Expected result | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| A4.1 | Drag a wall | Drag a wall between two rooms | Both rooms resize; sizes update in 2D and 3D | | |
| A4.2 | Drag a corner | Drag a room corner | Two walls move together | | |
| A4.3 | Cut with X | Hold X, drag a box in a corner of the hall, name it | A new room appears with a door | | |
| A4.4 | Undo | Press Undo | The last change goes back | | |
| A4.5 | Add floor and terrace | Press "＋ Add floor", then "＋ Add terrace" | Tabs: Ground floor, First floor, Terrace; stairs appear | | |
| A4.6 | Rules | Press the Rules button | List of checks; problems marked ⚠️ | | |
| A4.7 | Nirman edits | Type `make bedroom 1 bigger` | Bedroom grows; Nirman says what changed | | |
| A4.8 | Export | Export → 2D plan image, 3D view image, PDF report | Files download; PDF has cover, floors and checks | | |
| A4.9 | Saved | Reload the page | All changes still there | | |

### A5. Architect and dreamer working together

Tab 1 = Architect 1, Tab 2 = Dreamer 1, Tab 3 = Dreamer 2.

| ID | Test | Steps | Expected result | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| A5.1 | Invite | Tab 1: find `@ravi_home` → Invite to a project → fill plot 30 × 40, 2 bedrooms → Create | Project appears in the sidebar as "Waiting for … to accept" | | |
| A5.2 | Request arrives | Tab 2: look at "Requests" | Badge shows 1; the request names the architect and project | | |
| A5.3 | Not for others | Tab 3: look at "Requests" | No request | | |
| A5.4 | Accept | Tab 2: press Accept | Shared project opens with a green bar | | |
| A5.5 | Architect sees it | Tab 1 | Project status changes to accepted, without reloading | | |
| A5.6 | Chat dreamer → architect | Tab 2: send "Hello sir" | Appears in Tab 1 within a second or two | | |
| A5.7 | Chat architect → dreamer | Tab 1: open the project chat, reply | Appears in Tab 2 | | |
| A5.8 | Unread count | Tab 2: go to the home page; Tab 1 sends a message | Tab 2 shows an unread count on the project | | |
| A5.9 | Live edit | Tab 1: open the project, drag a wall | Tab 2 sees the change in 2D and 3D | | |
| A5.10 | Nirman in a project | Tab 2: type "Nirman, make the kitchen bigger" | Both tabs see the change and Nirman's reply | | |
| A5.11 | Privacy | Tab 3: paste the project's address from Tab 2 | Tab 3 cannot see the project | | |
| A5.12 | Decline | Tab 1: invite `@priya_home` to a second project; Tab 3: Decline | Tab 1 shows "declined" | | |
| A5.13 | Two architects | Tab 4: Architect 2 | Does not see Architect 1's projects | | |
| A5.14 | Same time edits | Tab 1 and Tab 2 drag different walls at the same moment | Note what happens (known limit: the last save wins) | | |

---

## Part B: different devices

Do Part A first. Then repeat these with each person on a different device.

How to open Nirman on another device:
- **Another laptop:** clone the repo there and run Live Server (`http://127.0.0.1:5500`). Everything works, including the mic.
- **A phone, before hosting:** connect the phone to the same Wi-Fi and open `http://<laptop-IP>:5500/index.html`. Login, chat and editing work; the microphone does not (browsers allow it only on `https` or `localhost`). Google sign-in may refuse this address; use email login.
- **After hosting (step 3 of the plan):** everyone opens the same `https://` link, and everything works on every device.

| ID | Test | Devices | Steps | Expected result | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Same account, two devices | Laptop + phone | Log in as Dreamer 1 on both | Same username, ID and saved houses on both | | |
| B2 | Invite across devices | Laptop A (architect) + Laptop B (dreamer) | Repeat A5.1 to A5.4 | Request arrives on Laptop B; accept works | | |
| B3 | Chat across devices | Laptop A + Laptop B | Send messages both ways | Each appears on the other device within a few seconds | | |
| B4 | Live edit across devices | Laptop A + Laptop B | Architect drags a wall | Dreamer's 2D and 3D update | | |
| B5 | Phone layout | Phone | Open home, editor, walk-through | Tabs 2D / Chat / 3D at the top; nothing cut off; no sideways scroll | | |
| B6 | Phone walking | Phone | Inside View, use the arrow pad, drag to look | Moves and looks around | | |
| B7 | Phone chat | Phone + laptop | Phone sends a message | Laptop receives it | | |
| B8 | Safari | Mac Safari | Run A1, A3, A4, A5.6 | All pass, or note what fails | | |
| B9 | Firefox | Firefox | Run A1, A3, A4, A5.6 | All pass, or note what fails | | |
| B10 | Slow internet | Phone on mobile data | Open a project and chat | Works; note how long things take | | |
| B11 | Offline moment | Laptop | Turn Wi-Fi off, send a message, turn it back on | Note whether the message arrives afterwards | | |

---

## Bugs found

| # | Test ID | Device and browser | What happened | Screenshot |
| --- | --- | --- | --- | --- |
| 1 | | | | |
