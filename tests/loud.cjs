/* A short sound seen on its part's meter. A busy machine draws too seldom to see every one (twice a second at worst), so
   it is struck again, each time at another moment between two frames, until the meter is caught. `strike` is told when
   it is not for the first time; `seen` is what the page is to show, if not the meter alone. */
"use strict";
module.exports = async (page, part, level, strike, seen = ([part, level]) => App.KidsMusic.levels()[part] > level) => {
  for (let tries = 0; tries < 30; tries++) {
    await strike(tries > 0);
    if (await page.waitForFunction(seen, [part, level], { timeout: 700 }).then(() => true, () => false)) return;
  }
  throw Error("the meter of part " + part + " never moves");
};
