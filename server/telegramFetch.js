// fetch() for Telegram's servers, with retries.
//
// From Render, connecting to Telegram fails now and then before any request is
// sent. Node gives each of a host's addresses only 250 ms to answer, which is
// tight for a far-away server, so allow longer and try again a few times.
const net = require('net');

if (net.setDefaultAutoSelectFamilyAttemptTimeout) net.setDefaultAutoSelectFamilyAttemptTimeout(3000);

const WAITS = [300, 1000, 2500];

async function telegramFetch(url, { timeout = 20000, ...options } = {}) {
  for (let n = 0; ; n++) {
    try {
      return await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
    } catch (e) {
      if (n >= WAITS.length || e.name === 'TimeoutError') {
        const why = e.cause && (e.cause.code || e.cause.message);
        throw new Error(`could not reach ${new URL(url).hostname}: ${why || e.message}`);
      }
      await new Promise((r) => setTimeout(r, WAITS[n]));
    }
  }
}

module.exports = telegramFetch;
