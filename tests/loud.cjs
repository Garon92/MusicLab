/* A short sound seen on its part's meter. A busy machine draws too seldom to see every one, so it is struck again until
   the meter is caught. `strike` is told when it is not for the first time. */
"use strict";
module.exports = async (page, part, level, strike) => {
  for (let tries = 0; tries < 6; tries++) {
    await strike(tries > 0);
    if (await page.waitForFunction(([part, level]) => App.KidsMusic.levels()[part] > level, [part, level], { timeout: 4000 }).then(() => true, () => false)) return;
  }
  throw Error("the meter of part " + part + " never moves");
};
