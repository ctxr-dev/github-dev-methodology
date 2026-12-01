# Security

## Report a problem in private

Use private vulnerability reporting: open the Security tab of the Calmer repository on GitHub and choose "Report a vulnerability". The direct address is https://github.com/ctxr-dev/calmer/security/advisories/new.

Do not open a public issue or a pull request for a security problem, and do not post details of it anywhere else until it is fixed.

Say in your report:

- what you found and which part of Calmer it is in;
- the steps to repeat it, in plain words;
- what someone could do with it;
- the Calmer version and the client you use.

Remove tokens, names, paths and other private text from the report before you send it.

## What counts

Calmer keeps locks that stop an AI agent from doing things it should not do, and it masks secrets in the text that it sends. These are security problems:

- a way around a lock, such as a command that the hook lets through when it should deny or ask;
- a secret or a private string that is sent in a posted text;
- a way to make Calmer write outside the places it owns;
- a pull request or an issue that Calmer posts without the user reading it first.

## What to expect

A maintainer reads each private report and answers it. When the problem is real, the fix and a release come before the details are made public.

## Supported versions

Only the latest release gets security fixes.
