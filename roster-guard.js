// myBins Roster Planner deploy guard — runs on EVERY change to the planner files (see roster-guard.yml).
// Reads the committed files directly (race-free, no network, no secrets) and FAILS the commit (exit 1)
// if an approved feature is missing from LIVE, if a feature lives in REVIEW but was not promoted to LIVE,
// if Mosman virtual-zoning reappears, or if the Deputy panel could render twice.
// This is what makes the regression check mandatory before a deploy can be considered good.
const fs = require('fs');

const FEATURES = [
  'function wireDrag',        // drag reorder + reassign between staff
  'function copyWeek',        // copy whole week
  'function copyLastWeek',    // copy last week
  'renderWorkload',           // area/density workload + readiness
  'renderTimes',              // start/finish times + fit check
  'offerDraftRestore',        // crash-safe autosave recovery
  'writeDraft'                // autosave
];
const read = p => fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
const count = (s, sub) => s.split(sub).length - 1;

const live = read('roster-planner.html');
const review = read('roster-planner-review.html');
const fails = [];

if (!live) { console.error('GUARD FAIL: roster-planner.html not found'); process.exit(1); }

for (const f of FEATURES) if (!live.includes(f)) fails.push('LIVE planner is missing approved feature: ' + f);
if (review) for (const f of FEATURES) {
  if (review.includes(f) && !live.includes(f)) fails.push('Feature present in REVIEW but NOT promoted to LIVE: ' + f);
}
if (/VIRTUAL AREA ZONING/.test(live)) fails.push('LIVE planner contains Mosman VIRTUAL AREA ZONING (must be absent)');
const baked = count(live, '/deputy/panel.js');
if (baked !== 0) fails.push('LIVE bakes the Deputy panel ' + baked + ' time(s); the worker also injects it -> double panel. Must be 0.');

if (fails.length) {
  console.error('ROSTER DEPLOY GUARD FAILED:\n - ' + fails.join('\n - '));
  process.exit(1);
}
console.log('Roster deploy guard PASSED: all ' + FEATURES.length + ' approved features live, review<=live, no Mosman, single Deputy panel.');
