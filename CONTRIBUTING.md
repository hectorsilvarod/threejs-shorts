# Contributing

Thanks for helping improve threejs-shorts!

## Set up

```bash
git clone https://github.com/hectorsilvarod/threejs-shorts.git
cd threejs-shorts
npm run setup
```

Create a branch for your change, for example `git switch -c add-park-set`.

## Before opening a pull request

1. Run `npm test`.
2. If you changed rendering or visuals, run `npm run test:smoke` and include a screenshot or short description of the visual result.
3. Run `npm run check-public`.
4. Describe what changed and why.

Keep changes focused. Add tests for bug fixes and new behavior. Do not commit rendered videos, dependency folders, credentials, or personal information.

## Reporting bugs

Include your operating system, Node.js and Python versions, the command you ran, and the full error message. A small scene that reproduces the problem is especially helpful.
