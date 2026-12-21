export function watchDev(child, logName) {
  const watch = { death: null, stopping: false };
  child.once("exit", (code, signal) => {
    if (!watch.stopping) watch.death = { code, signal, logName };
  });
  return watch;
}

export function deathText(death) {
  const how = death.signal ? `signal ${death.signal}` : `exit code ${death.code}`;
  return `the dev server died during the run (${how}; see .wrangler/${death.logName})`;
}

export function failureLines(name, error, watch) {
  if (!watch?.death) return [`not ok - ${name}`, error?.stack ?? String(error)];
  return [`not ok - ${name} # ${deathText(watch.death)}`, `the check's own error, a symptom of the dead server: ${String(error?.message ?? error).split("\n")[0]}`];
}
