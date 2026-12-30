# The download holds what is there now, not the history of changes

- Status: accepted
- Decided by: captain

The download of a home has its things, reminders, dates, payments, notes and proofs, and who paid. Its `data.json` also says who added most of them. It has no list of later changes, and no names, notes or amounts that were replaced.

It leaves out the times at which the app recorded what somebody did, and the clock of the files in the ZIP stands at midnight. It has the days that people chose, such as the day of a payment, and the day on which a thing went to the archive. Our ids begin with the moment at which they were made, so each copy gets new ones, which only tie its own rows together. A phone names a photo after the moment at which it was taken, so a photo is called after its thing instead, with the day if it belongs to a payment. A name that somebody chose for a photo goes too, because no program can tell the two apart.

A PDF stays as it was uploaded, with its name, and can hold the time at which it was made. So can a note, when somebody wrote a time in it.

## Why

- The history still holds what somebody replaced or threw away: an old amount, a note that was meant for nobody, a name. Of these, the app itself shows only old amounts, and what is in the bin stays out of the download. With the history, all of it would come back in.
- What a person needs later is whether a bill was paid, when, by whom and how much. That is in the download already, with the proof.
- The moment at which each thing was typed in shows when the others at home were awake and busy, and nobody needs that to prove a payment.

## What we rejected

- **All of it.** It would hand the corrections of everybody at home to each person who leaves.
- **The list that the app shows.** It says who changed which thing and when, with the amount at that moment. That helps to undo a mistake, and nobody can undo anything in a copy.
- **Leaving the moments out, and keeping our ids.** Any program can read the moment back from the id.

## What would make us reopen this

A person asks for it because of a dispute about who changed something, or the lawyer says that the law asks for it when somebody wants a copy of their data. Or somebody wants to compare two copies by program, which the new ids prevent.
