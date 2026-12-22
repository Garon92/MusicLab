/* A press held until it counts. The band's holds end by a timer of their own, which a busy machine runs late: a test lets
   go once the hold is over, not after a fixed time. */
"use strict";
module.exports = async (page, timeout = 9000) => {
  await page.waitForFunction(() => document.querySelector(".holding"), null, { timeout });
  await page.waitForFunction(() => !document.querySelector(".holding"), null, { timeout });
};
