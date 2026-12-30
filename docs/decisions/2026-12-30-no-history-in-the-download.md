# The download holds what is there now, not the history of changes

- Status: accepted
- Decided by: captain

The download of a home has its things, reminders, dates, payments, notes and proofs, and who paid. Its `data.json` also has the moment at which each of them was added, and for most of them by whom. It has no list of later changes, and no names, notes or amounts that were replaced.

## Why

- The history still holds what somebody replaced or threw away: an old amount, a note that was meant for nobody, a name. Of these, the app itself shows only old amounts, and what is in the bin stays out of the download. With the history, all of it would come back in.
- What a person needs later is whether a bill was paid, when, by whom and how much. That is in the download already, with the proof.

## What we rejected

- **All of it.** It would hand the corrections of everybody at home to each person who leaves.
- **The list that the app shows.** It says who changed which thing and when, with the amount at that moment. That helps to undo a mistake, and nobody can undo anything in a copy.

## What would make us reopen this

A person asks for it because of a dispute about who changed something, or the lawyer says that the law asks for it when somebody wants a copy of their data.
