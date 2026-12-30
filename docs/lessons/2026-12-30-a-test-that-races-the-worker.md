# A test that waits for the worker must also work when the worker looked first

- Status: covered by [deploy/test.sh](../../deploy/test.sh)
- Seen: 1

## What happened

`ci` failed on `main` with "a reminder comes by email", after a change that did not touch the app or `deploy/`. The same commit passed in `staging`.

## Why

The worker looks every 2 seconds in this test. When it looked after the sign-in and before the bill was there, it had nothing to say and was done with that day. The bill then waited for the next day, and the test gave up after 45 seconds.

For a person this is right: one message a day, and what they add later that day comes with the next one.

## What prevents it

The test makes the worker forget an empty day once the bill is there. With a pause of 5 seconds after the sign-in, the old test failed and the new one passes.
